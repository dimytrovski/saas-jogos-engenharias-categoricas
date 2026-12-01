import { NextRequest, NextResponse } from "next/server";
import { Payment } from "mercadopago";
import { mpClient } from "@/lib/mercadopago";

export async function POST(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));

    const topic = searchParams.get("type") || searchParams.get("topic") || body?.type;
    const paymentId =
      searchParams.get("data.id") ||
      searchParams.get("id") ||
      body?.data?.id;

    if (paymentId && (!topic || topic === "payment")) {
      const payment = new Payment(mpClient);
      const paymentInfo = await payment.get({ id: String(paymentId) });

      // TODO: Atualiza o estado do sócio/pedido no teu banco usando:
      // paymentInfo.id, paymentInfo.status, paymentInfo.external_reference
      console.log("Webhook Mercado Pago:", {
        id: paymentInfo.id,
        status: paymentInfo.status,
        externalReference: paymentInfo.external_reference,
      });
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (error) {
    console.error("Erro no webhook do Mercado Pago:", error);
    return NextResponse.json({ error: "Erro ao processar webhook" }, { status: 500 });
  }
}
