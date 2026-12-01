import { MercadoPagoConfig, Payment } from "mercadopago";
import { NextRequest, NextResponse } from "next/server";

const notificationUrl =
  "https://synstromsaas.vercel.app/api/payments/webhook";

export async function POST(req: NextRequest) {
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
    }

    const payload = body as Record<string, unknown>;
    const amount =
      typeof payload.amount === "number" || typeof payload.amount === "string"
        ? Number(payload.amount)
        : NaN;
    const payerEmail =
      typeof payload.payerEmail === "string" ? payload.payerEmail.trim() : "";
    const externalReference =
      typeof payload.externalReference === "string"
        ? payload.externalReference.trim()
        : undefined;

    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !payerEmail ||
      (payload.externalReference !== undefined && !externalReference)
    ) {
      return NextResponse.json(
        {
          error:
            "Os campos 'amount' (maior que 0) e 'payerEmail' são obrigatórios; 'externalReference', quando informado, deve ser válido.",
        },
        { status: 400 }
      );
    }

    const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
    if (!accessToken) {
      console.error("[Payments Pix] MERCADO_PAGO_ACCESS_TOKEN ausente.");
      return NextResponse.json(
        { error: "Mercado Pago não está configurado." },
        { status: 500 }
      );
    }

    const payment = new Payment(new MercadoPagoConfig({ accessToken }));
    const result = await payment.create({
      body: {
        transaction_amount: amount,
        description:
          typeof payload.description === "string" && payload.description.trim()
            ? payload.description.trim()
            : "Pagamento Pix - Clube Elite FC",
        payment_method_id: "pix",
        notification_url: notificationUrl,
        ...(externalReference ? { external_reference: externalReference } : {}),
        payer: { email: payerEmail },
      },
    });

    const transactionData = result.point_of_interaction?.transaction_data;

    return NextResponse.json({
      id: result.id,
      status: result.status,
      externalReference:
        result.external_reference ?? externalReference ?? null,
      qrCode: transactionData?.qr_code ?? null,
      qrCodeBase64: transactionData?.qr_code_base64 ?? null,
      ticketUrl: transactionData?.ticket_url ?? null,
    });
  } catch (error) {
    console.error("[Payments Pix] Falha ao criar pagamento:", error);
    return NextResponse.json(
      { error: "Falha ao gerar o pagamento Pix no Mercado Pago." },
      { status: 500 }
    );
  }
}
