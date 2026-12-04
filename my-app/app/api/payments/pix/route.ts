import { createHash } from "node:crypto";
import { MercadoPagoConfig, Payment } from "mercadopago";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";
import {
  FirestoreValue,
  getFirestoreDocument,
  getFirestoreNumber,
  getFirestoreString,
  patchFirestoreDocument,
} from "@/lib/firestore-rest";
import { trackPurchase } from "@/lib/analytics/ga4";

export const runtime = "nodejs";

function isTerminalPaymentStatus(status: string | null): boolean {
  return ["cancelled", "charged_back", "refunded", "rejected"].includes(
    status ?? ""
  );
}

function paymentResponse(
  result: Awaited<ReturnType<Payment["get"]>>,
  externalReference: string,
  fallbackFields?: Record<string, FirestoreValue>
) {
  const transactionData = result.point_of_interaction?.transaction_data;
  return {
    id: result.id,
    status: result.status,
    externalReference:
      result.external_reference ?? externalReference,
    qrCode:
      transactionData?.qr_code ??
      fallbackFields?.qrCode?.stringValue ??
      null,
    qrCodeBase64:
      transactionData?.qr_code_base64 ??
      fallbackFields?.qrCodeBase64?.stringValue ??
      null,
    ticketUrl:
      transactionData?.ticket_url ??
      fallbackFields?.ticketUrl?.stringValue ??
      null,
  };
}

function amountToCents(amount: number): number | null {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 99_999_999.99) {
    return null;
  }
  const cents = Math.round(amount * 100);
  return Math.abs(amount * 100 - cents) < 0.000001 ? cents : null;
}

function paymentMatchesInvoice(
  payment: Awaited<ReturnType<Payment["get"]>>,
  externalReference: string,
  amountCents: number
): boolean {
  return (
    String(payment.external_reference ?? "") === externalReference &&
    payment.currency_id === "BRL" &&
    amountToCents(payment.transaction_amount ?? 0) === amountCents
  );
}

export async function POST(req: NextRequest) {
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
    }

    const payload = body as Record<string, unknown>;
    const externalReference =
      typeof payload.externalReference === "string"
        ? payload.externalReference.trim()
        : "";

    if (!externalReference || externalReference.length > 140) {
      return NextResponse.json(
        { error: "Informe uma referência de invoice válida." },
        { status: 400 }
      );
    }

    const user = await getCurrentAuthenticatedUser();
    if (!user) {
      return NextResponse.json(
        { error: "Autenticação necessária." },
        { status: 401 }
      );
    }

    const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
    const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
    const notificationUrl = process.env.MERCADO_PAGO_INVOICE_WEBHOOK_URL;
    if (!accessToken || !webhookSecret || !notificationUrl) {
      console.error("[Payments Pix] Credenciais ou URL do webhook ausentes.");
      return NextResponse.json(
        { error: "Cobrança Pix não está configurada." },
        { status: 503 }
      );
    }

    let parsedNotificationUrl: URL;
    try {
      parsedNotificationUrl = new URL(notificationUrl);
    } catch {
      console.error("[Payments Pix] URL do webhook de invoice inválida.");
      return NextResponse.json(
        { error: "A URL do webhook de cobrança está inválida." },
        { status: 503 }
      );
    }
    if (
      parsedNotificationUrl.protocol !== "https:" ||
      parsedNotificationUrl.pathname !== "/api/payments/webhook"
    ) {
      console.error("[Payments Pix] URL do webhook deve usar HTTPS e a rota de invoice.");
      return NextResponse.json(
        { error: "A URL do webhook de cobrança deve usar HTTPS e apontar para a rota de invoice." },
        { status: 503 }
      );
    }

    const invoice = await getFirestoreDocument(
      "billing_invoices",
      externalReference
    );
    if (!invoice) {
      return NextResponse.json(
        { error: "Invoice não encontrada." },
        { status: 404 }
      );
    }

    if (invoice.fields?.userId?.integerValue !== user.id) {
      return NextResponse.json(
        { error: "Invoice não pertence a esta conta." },
        { status: 403 }
      );
    }

    const invoiceStatus = getFirestoreString(invoice.fields, "status");
    if (invoiceStatus === "paid") {
      return NextResponse.json(
        { error: "Esta invoice já foi paga." },
        { status: 409 }
      );
    }
    if (invoiceStatus !== "pending") {
      return NextResponse.json(
        { error: "Esta invoice não está disponível para pagamento." },
        { status: 409 }
      );
    }

    const amount = getFirestoreNumber(invoice.fields, "amountBRL");
    const customerId = getFirestoreNumber(invoice.fields, "userId");
    const payerEmail = getFirestoreString(invoice.fields, "payerEmail");
    const amountCents = amount === null ? null : amountToCents(amount);
    if (
      amountCents === null ||
      !payerEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail)
    ) {
      return NextResponse.json(
        { error: "A invoice não possui valor ou e-mail de cobrança válidos." },
        { status: 409 }
      );
    }

    const paymentClient = new Payment(new MercadoPagoConfig({ accessToken }));
    const existingPaymentId = getFirestoreString(invoice.fields, "paymentId");
    if (existingPaymentId) {
      const existingPayment = await paymentClient.get({ id: existingPaymentId });
      if (!paymentMatchesInvoice(existingPayment, externalReference, amountCents)) {
        console.error("[Payments Pix] Pagamento existente não corresponde à invoice.", {
          invoiceId: externalReference,
          paymentId: existingPaymentId,
        });
        return NextResponse.json(
          { error: "O pagamento existente não corresponde a esta cobrança." },
          { status: 409 }
        );
      }
      if (existingPayment.status === "approved") {
        await patchFirestoreDocument("billing_invoices", externalReference, {
          status: "paid",
          paymentStatus: "approved",
          paymentId: existingPaymentId,
          paidAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        if (customerId !== null) {
          try {
            await trackPurchase({
              transactionId: existingPaymentId,
              value: amountCents / 100,
              currency: "BRL",
              customerId: String(customerId),
              items: [
                {
                  item_id:
                    getFirestoreString(invoice.fields, "itemId") ??
                    externalReference,
                  item_name:
                    getFirestoreString(invoice.fields, "itemName") ??
                    getFirestoreString(invoice.fields, "description") ??
                    externalReference,
                  price: amountCents / 100,
                  quantity: 1,
                },
              ],
            });
          } catch (error) {
            console.error("[Payments Pix] Falha ao enviar purchase ao GA4.", {
              invoiceId: externalReference,
              paymentId: existingPaymentId,
              errorName: error instanceof Error ? error.name : "UnknownError",
            });
          }
        } else {
          console.error("[Payments Pix] Invoice sem userId para o GA4.", {
            invoiceId: externalReference,
            paymentId: existingPaymentId,
          });
        }
        return NextResponse.json(
          { error: "Esta invoice já foi paga." },
          { status: 409 }
        );
      }
      if (isTerminalPaymentStatus(existingPayment.status ?? null)) {
        return NextResponse.json(
          { error: "O pagamento anterior foi encerrado. Solicite uma nova invoice para tentar novamente." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        paymentResponse(existingPayment, externalReference, invoice.fields)
      );
    }

    const idempotencyKey = createHash("sha256")
      .update(`${user.id}:${externalReference}:pix-v1`)
      .digest("hex");

    const result = await paymentClient.create({
      body: {
        transaction_amount: amountCents / 100,
        description: `Cobrança ${externalReference}`,
        payment_method_id: "pix",
        notification_url: notificationUrl,
        external_reference: externalReference,
        payer: { email: payerEmail },
      },
      requestOptions: { idempotencyKey },
    });
    if (result.id === undefined || result.id === null) {
      throw new Error("Mercado Pago não retornou o identificador do pagamento.");
    }
    if (!paymentMatchesInvoice(result, externalReference, amountCents)) {
      throw new Error("Mercado Pago retornou um pagamento que não corresponde à invoice.");
    }

    const response = paymentResponse(result, externalReference);
    await patchFirestoreDocument("billing_invoices", externalReference, {
      ...(result.status === "approved"
        ? { status: "paid", paidAt: new Date().toISOString() }
        : {}),
      paymentId: String(result.id),
      paymentStatus: result.status ?? "unknown",
      qrCode: response.qrCode,
      qrCodeBase64: response.qrCodeBase64,
      ticketUrl: response.ticketUrl,
      updatedAt: new Date().toISOString(),
    });

    if (result.status === "approved") {
      try {
        if (customerId === null) {
          throw new Error("Invoice sem userId para identificação pseudônima no GA4.");
        }
        await trackPurchase({
          transactionId: String(result.id),
          value: amountCents / 100,
          currency: "BRL",
          customerId: String(customerId),
          items: [
            {
              item_id:
                getFirestoreString(invoice.fields, "itemId") ?? externalReference,
              item_name:
                getFirestoreString(invoice.fields, "itemName") ??
                getFirestoreString(invoice.fields, "description") ??
                externalReference,
              price: amountCents / 100,
              quantity: 1,
            },
          ],
        });
      } catch (error) {
        console.error("[Payments Pix] Falha ao enviar purchase ao GA4.", {
          invoiceId: externalReference,
          paymentId: String(result.id),
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
      }
    }

    return NextResponse.json(response);
  } catch (error) {
    console.error("[Payments Pix] Falha ao criar pagamento:", error);
    return NextResponse.json(
      { error: "Falha ao gerar o pagamento Pix no Mercado Pago." },
      { status: 500 }
    );
  }
}
