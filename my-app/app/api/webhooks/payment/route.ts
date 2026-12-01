import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

interface PaymentWebhookPayload {
  eventId?: string;
  transactionId?: string;
  status?: "approved" | "pending" | "failed" | "refunded";
  amountBRL?: number;
  method?: string;
  settlementVault?: string;
}

// Registro em memória no processo do servidor para idempotência básica (em produção, use banco/Redis)
const processedEventIds = new Set<string>();

export function computeExpectedSignature(rawBody: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

function isSignatureValid(rawBody: string, providedHex: string | null, secret: string): boolean {
  if (!providedHex || !/^[0-9a-fA-F]{64}$/.test(providedHex.trim())) {
    return false;
  }
  const expectedHex = computeExpectedSignature(rawBody, secret);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const providedBuf = Buffer.from(providedHex.trim().toLowerCase(), "hex");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { ok: false, error: "Este endpoint é exclusivo para simulação local; use o webhook do Mercado Pago." },
      { status: 404 }
    );
  }

  const secret = process.env.CHECKOUT_WEBHOOK_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    return NextResponse.json(
      { ok: false, error: "CHECKOUT_WEBHOOK_SECRET não configurado corretamente." },
      { status: 503 }
    );
  }

  try {
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("x-webhook-signature");

    if (!isSignatureValid(rawBody, signatureHeader, secret)) {
      return NextResponse.json(
        {
          ok: false,
          verified: false,
          error: "Assinatura HMAC inválida ou ausente. Evento rejeitado por segurança.",
        },
        { status: 401 }
      );
    }

    const payload = JSON.parse(rawBody) as PaymentWebhookPayload;
    const eventId = (payload.eventId || "").trim();

    if (!eventId) {
      return NextResponse.json(
        {
          ok: false,
          verified: true,
          error: "Campo eventId obrigatório para controle de idempotência.",
        },
        { status: 400 }
      );
    }

    if (processedEventIds.has(eventId)) {
      return NextResponse.json({
        ok: true,
        verified: true,
        idempotentReplay: true,
        eventId,
        message:
          "Evento já processado anteriormente. Ignorado com segurança para evitar duplicidade.",
      });
    }

    processedEventIds.add(eventId);

    const amountBRL =
      typeof payload.amountBRL === "number" && Number.isFinite(payload.amountBRL)
        ? Number(payload.amountBRL.toFixed(2))
        : 24.9;

    const status = payload.status || "approved";
    return NextResponse.json({
      ok: true,
      verified: true,
      idempotentReplay: false,
      eventId,
      transactionId: payload.transactionId || `TXN-${Date.now().toString(36).toUpperCase()}`,
      status,
      amountBRL,
      currency: "BRL",
      method: payload.method || "Pix",
      rawBankDataExposed: false,
      message:
        "Simulação local: assinatura HMAC validada. Nenhuma cobrança real ou alteração persistente foi realizada.",
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        verified: false,
        error: "Payload JSON inválido no webhook.",
      },
      { status: 400 }
    );
  }
}