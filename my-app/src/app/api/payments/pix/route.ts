import { NextRequest, NextResponse } from "next/server";
import { Payment } from "mercadopago";
import { mpClient } from "@/lib/mercadopago";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { amount, description, payerEmail, externalReference } = body;

    if (!amount || Number(amount) <= 0 || !payerEmail) {
      return NextResponse.json(
        { error: "Os campos 'amount' (maior que 0) e 'payerEmail' são obrigatórios." },
        { status: 400 }
      );
    }

    const payment = new Payment(mpClient);

    const result = await payment.create({
      body: {
        transaction_amount: Number(amount),
        description: description || "Pagamento Pix - Clube Elite FC",
        payment_method_id: "pix",
        external_reference: externalReference,
        payer: {
          email: payerEmail,
        },
      },
    });

    const txData = result.point_of_interaction?.transaction_data;

    return NextResponse.json({
      id: result.id,
      status: result.status,
      qrCode: txData?.qr_code,
      qrCodeBase64: txData?.qr_code_base64,
      ticketUrl: txData?.ticket_url,
    });
  } catch (error) {
    console.error("Erro ao criar pagamento Pix:", error);
    return NextResponse.json(
      { error: "Falha ao gerar o pagamento Pix no Mercado Pago." },
      { status: 500 }
    );
  }
}
