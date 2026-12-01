import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      ok: false,
      code: "PAYMENT_CONFIRMATION_REQUIRED",
      error: "Ativação direta desabilitada. O plano só pode ser ativado após confirmação do gateway."
    },
    { status: 409 }
  );
}
