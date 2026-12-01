import { NextRequest, NextResponse } from "next/server";
import { MercadoPagoConfig, Payment } from "mercadopago";

const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
const mpClient = accessToken ? new MercadoPagoConfig({ accessToken }) : null;

function toFirestoreFields(data: Record<string, unknown>) {
  const fields: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) {
      fields[key] = { nullValue: null };
    } else if (typeof value === "boolean") {
      fields[key] = { booleanValue: value };
    } else if (typeof value === "number") {
      fields[key] = Number.isInteger(value)
        ? { integerValue: String(value) }
        : { doubleValue: value };
    } else {
      fields[key] = { stringValue: String(value) };
    }
  }

  return fields;
}

async function patchFirestoreDocument(
  projectId: string,
  collection: string,
  docId: string,
  data: Record<string, unknown>
) {
  const encodedId = encodeURIComponent(docId);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/${encodeURIComponent(collection)}/${encodedId}`;

  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: toFirestoreFields(data),
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore REST error (${res.status}): ${errText}`);
  }
}

async function syncPaymentToFirestore(payload: {
  paymentId: string;
  status: string;
  externalReference?: string | null;
  amount?: number | null;
  payerEmail?: string | null;
}) {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    "clube-elite-fc";

  const nowIso = new Date().toISOString();
  const paymentDocId = String(payload.paymentId);

  await patchFirestoreDocument(projectId, "payments", paymentDocId, {
    paymentId: paymentDocId,
    status: payload.status,
    externalReference: payload.externalReference ?? null,
    amount: payload.amount ?? null,
    payerEmail: payload.payerEmail ?? null,
    updatedAt: nowIso,
    ...(payload.status === "approved" ? { paidAt: nowIso } : {}),
  });

  if (payload.status === "approved" && payload.externalReference) {
    await patchFirestoreDocument(
      projectId,
      "billing_invoices",
      String(payload.externalReference),
      {
        status: "paid",
        paymentId: paymentDocId,
        paidAt: nowIso,
        updatedAt: nowIso,
      }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { searchParams } = new URL(req.url);

    const paymentId =
      body?.data?.id ||
      searchParams.get("data.id") ||
      (body?.type === "payment" || searchParams.get("type") === "payment"
        ? body?.id || searchParams.get("id")
        : null);

    if (!paymentId) {
      return NextResponse.json({ received: true, ignored: true }, { status: 200 });
    }

    if (!mpClient) {
      console.error("[Webhook] MERCADO_PAGO_ACCESS_TOKEN ausente.");
      return NextResponse.json({ error: "Token não configurado" }, { status: 500 });
    }

    const paymentClient = new Payment(mpClient);
    const paymentInfo = await paymentClient.get({ id: String(paymentId) });

    const status = paymentInfo.status || "unknown";
    const externalReference = paymentInfo.external_reference || null;
    const amount = paymentInfo.transaction_amount ?? null;
    const payerEmail = paymentInfo.payer?.email ?? null;

    await syncPaymentToFirestore({
      paymentId: String(paymentId),
      status,
      externalReference,
      amount,
      payerEmail,
    });

    return NextResponse.json(
      {
        received: true,
        paymentId: String(paymentId),
        status,
        synced: true,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[Webhook Mercado Pago Error]", error);
    return NextResponse.json(
      { error: "Erro ao processar webhook" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    { ok: true, endpoint: "/api/payments/webhook" },
    { status: 200 }
  );
}
