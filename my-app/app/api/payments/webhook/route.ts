import { NextRequest, NextResponse } from "next/server";
import type { FirestoreDocument } from "@/lib/firestore-rest";
import {
  getFirestoreDocument,
  getFirestoreNumber,
  getFirestoreString,
  patchFirestoreDocument,
} from "@/lib/firestore-rest";
import { trackPurchase } from "@/lib/analytics/ga4";
import { isMercadoPagoSignatureValid } from "@/lib/mercadopago-webhook-signature";

export const runtime = "nodejs";

interface MercadoPagoPayment {
  id?: string | number;
  status?: string;
  currency_id?: string;
  transaction_amount?: number;
  external_reference?: string;
  payer?: { email?: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function amountToCents(amount: number): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const cents = Math.round(amount * 100);
  return Math.abs(amount * 100 - cents) < 0.000001 ? cents : null;
}

function readPaymentId(
  payload: Record<string, unknown>,
  searchParams: URLSearchParams
): string {
  const data = isRecord(payload.data) ? payload.data : {};
  const queryId = searchParams.get("data.id") || searchParams.get("id");
  const payloadId =
    typeof data.id === "string" || typeof data.id === "number"
      ? String(data.id)
      : "";
  const fallbackId =
    (payload.type === "payment" || searchParams.get("type") === "payment") &&
    (typeof payload.id === "string" || typeof payload.id === "number")
      ? String(payload.id)
      : "";
  return (queryId || payloadId || fallbackId).trim();
}

function isMatchingInvoicePayment(
  payment: MercadoPagoPayment,
  invoiceId: string,
  expectedAmountCents: number
): boolean {
  return (
    String(payment.external_reference ?? "") === invoiceId &&
    payment.currency_id === "BRL" &&
    amountToCents(payment.transaction_amount ?? 0) === expectedAmountCents
  );
}

export async function POST(req: NextRequest) {
  const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!accessToken || !webhookSecret) {
    console.error("[Payments Webhook] Mercado Pago ou assinatura não configurados.");
    return NextResponse.json(
      { error: "Webhook de pagamento não configurado." },
      { status: 503 }
    );
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON inválido." }, { status: 400 });
  }
  if (!isRecord(payload)) {
    return NextResponse.json({ error: "Payload JSON inválido." }, { status: 400 });
  }

  const { searchParams } = new URL(req.url);
  const paymentId = readPaymentId(payload, searchParams);
  if (!/^\d{1,32}$/.test(paymentId)) {
    return NextResponse.json(
      { error: "Identificador de pagamento inválido." },
      { status: 400 }
    );
  }

  if (
    !isMercadoPagoSignatureValid(
      paymentId,
      req.headers.get("x-request-id"),
      req.headers.get("x-signature"),
      webhookSecret
    )
  ) {
    return NextResponse.json(
      { error: "Assinatura Mercado Pago inválida." },
      { status: 401 }
    );
  }

  const notificationType =
    (typeof payload.type === "string" ? payload.type : "") ||
    searchParams.get("type") ||
    searchParams.get("topic") ||
    "";
  if (notificationType && notificationType !== "payment") {
    return NextResponse.json({ received: true, ignored: true }, { status: 200 });
  }

  let providerResponse: Response;
  try {
    providerResponse = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }
    );
  } catch (error) {
    console.error("[Payments Webhook] Falha ao consultar Mercado Pago.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Não foi possível confirmar o pagamento." },
      { status: 502 }
    );
  }

  if (!providerResponse.ok) {
    console.error("[Payments Webhook] Mercado Pago recusou a consulta.", {
      status: providerResponse.status,
    });
    return NextResponse.json(
      { error: "Mercado Pago não confirmou o pagamento." },
      { status: 502 }
    );
  }

  let payment: MercadoPagoPayment;
  try {
    const body: unknown = await providerResponse.json();
    if (!isRecord(body)) throw new Error("Resposta de pagamento inválida.");
    payment = body as MercadoPagoPayment;
  } catch (error) {
    console.error("[Payments Webhook] Resposta inválida do Mercado Pago.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Resposta inválida do Mercado Pago." },
      { status: 502 }
    );
  }

  if (String(payment.id ?? "") !== paymentId || !payment.status) {
    return NextResponse.json(
      { error: "Identidade ou estado do pagamento inválido." },
      { status: 502 }
    );
  }

  const invoiceId = payment.external_reference;
  if (!invoiceId || invoiceId.length > 140 || invoiceId.includes("/")) {
    return NextResponse.json(
      { received: true, ignored: true, reason: "invalid_invoice_reference" },
      { status: 200 }
    );
  }

  let invoice: FirestoreDocument | null;
  try {
    invoice = await getFirestoreDocument("billing_invoices", invoiceId);
  } catch (error) {
    console.error("[Payments Webhook] Falha ao carregar invoice.", {
      invoiceId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Não foi possível validar a cobrança." },
      { status: 503 }
    );
  }
  if (!invoice) {
    console.error("[Payments Webhook] Invoice de pagamento não encontrada.", {
      invoiceId,
      paymentId,
    });
    return NextResponse.json(
      { received: true, ignored: true, reason: "invoice_not_found" },
      { status: 200 }
    );
  }

  const expectedAmount = getFirestoreNumber(invoice.fields, "amountBRL");
  const expectedAmountCents =
    expectedAmount === null ? null : amountToCents(expectedAmount);
  const invoicePaymentId = getFirestoreString(invoice.fields, "paymentId");
  const invoiceStatus = getFirestoreString(invoice.fields, "status");
  if (
    expectedAmountCents === null ||
    !isMatchingInvoicePayment(payment, invoiceId, expectedAmountCents) ||
    (invoicePaymentId !== null && invoicePaymentId !== paymentId) ||
    (invoiceStatus !== "pending" && invoiceStatus !== "paid") ||
    (invoiceStatus === "paid" && invoicePaymentId !== paymentId)
  ) {
    console.error("[Payments Webhook] Pagamento não corresponde à invoice.", {
      invoiceId,
      paymentId,
      currency: payment.currency_id ?? null,
    });
    return NextResponse.json(
      { received: true, ignored: true, reason: "invoice_payment_mismatch" },
      { status: 200 }
    );
  }

  const nowIso = new Date().toISOString();
  const firstApproval = payment.status === "approved" && invoiceStatus === "pending";
  try {
    await patchFirestoreDocument("payments", paymentId, {
      paymentId,
      status: payment.status,
      externalReference: invoiceId,
      amount: payment.transaction_amount ?? null,
      currency: payment.currency_id ?? null,
      payerEmail: payment.payer?.email ?? null,
      updatedAt: nowIso,
      ...(firstApproval ? { paidAt: nowIso } : {}),
    });

    await patchFirestoreDocument("billing_invoices", invoiceId, {
      ...(firstApproval ? { status: "paid", paidAt: nowIso } : {}),
      paymentId,
      paymentStatus: payment.status,
      updatedAt: nowIso,
    });
  } catch (error) {
    console.error("[Payments Webhook] Falha ao persistir estado do pagamento.", {
      invoiceId,
      paymentId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Não foi possível atualizar o estado da cobrança." },
      { status: 503 }
    );
  }

  if (payment.status === "approved") {
    const customerId = getFirestoreNumber(invoice.fields, "userId");
    try {
      if (customerId === null) {
        throw new Error("Invoice sem userId para identificação pseudônima no GA4.");
      }
      await trackPurchase({
        transactionId: paymentId,
        value: expectedAmountCents / 100,
        currency: "BRL",
        customerId: String(customerId),
        items: [
          {
            item_id: getFirestoreString(invoice.fields, "itemId") ?? invoiceId,
            item_name:
              getFirestoreString(invoice.fields, "itemName") ??
              getFirestoreString(invoice.fields, "description") ??
              invoiceId,
            price: expectedAmountCents / 100,
            quantity: 1,
          },
        ],
      });
    } catch (error) {
      console.error("[Payments Webhook] Falha ao enviar purchase ao GA4.", {
        invoiceId,
        paymentId,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }

  return NextResponse.json(
    {
      received: true,
      paymentId,
      status: payment.status,
      synced: true,
    },
    { status: 200 }
  );
}

export async function GET() {
  return NextResponse.json(
    { ok: true, endpoint: "/api/payments/webhook" },
    { status: 200 }
  );
}
