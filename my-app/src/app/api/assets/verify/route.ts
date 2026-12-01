import { NextRequest, NextResponse } from "next/server";
import { verifyAsset } from "@/services/ipVerificationService";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { imageBase64, assetHash, licenseeAddress } = body;

    const result = await verifyAsset({ imageBase64, assetHash, licenseeAddress });
    return NextResponse.json({ ok: true, data: result }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro interno no servidor.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
