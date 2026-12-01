import { NextRequest, NextResponse } from "next/server";
import { MercadoPagoConfig, Payment } from "mercadopago";

const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
const mpClient = accessToken ? new MercadoPagoConfig({ accessToken }) : null;

async function updateFirestorePayment(payload: {
  paymentId: string;
  status: string;
  externalReference?: string | null;
  amount?: number | null;
  payerEmail?: string | null;
}) {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (!projectId) {
    console.warn("[Webhook] FIREBASE_PROJECT_ID não configurado; estado não gravado no Firestore.");
    return;
  }

  const docId = payload.externalReference || payload.paymentId;
  const nowIso = new Date().toISOString();

  // Tenta usar firebase-admin se disponível no ambiente
  try {
    const adminMod = await import("firebase-admin/app");
    const firestoreMod = await import("firebase-admin/firestore");

    if (!adminMod.getApps().length) {
      if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
        const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
        adminMod.initializeApp({
          credential: adminMod.cert(serviceAccount),
          projectId,
        });
      } else {
        adminMod.initializeApp({ projectId });
      }
    }

    const db = firestoreMod.getFirestore();
    await db
      .collection("payments")
      .doc(String(docId))
      .set(
        {
          paymentId: String(payload.paymentId),
          status: payload.status,
          externalReference: payload.externalReference ?? null,
          amount: payload.amount ?? null,
          payerEmail: payload.payerEmail ?? null,
          updatedAt: nowIso,
          ...(payload.status === "approved" ? { paidAt: nowIso } : {}),
        },
        { merge: true }
      );

    if (payload.status === "approved" && payload.externalReference) {
      await db
        .collection("billing_invoices")
        .doc(String(payload.externalReference))
        .set(
          {
            status: "paid",
            paymentId: String(payload.paymentId),
            paidAt: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
    }
  } catch (err) {
    console.error("[Webhook] Falha ao atualizar Firestore via firebase-admin:", err);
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

    console.log("[Webhook Mercado Pago]", {
      paymentId: String(paymentId),
      status,
      externalReference,
      amount,
    });

    await updateFirestorePayment({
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
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[Webhook Mercado Pago Error]", error);
    return NextResponse.json({ error: "Erro ao processar webhook" }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json(
    { ok: true, endpoint: "/api/payments/webhook" },
    { status: 200 }
  );
}
