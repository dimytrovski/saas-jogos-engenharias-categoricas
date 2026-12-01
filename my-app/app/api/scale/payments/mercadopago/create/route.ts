import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { getDigestPool } from "@/lib/digest-db";
import { recordAuditLog } from "@/lib/scale-governance";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";

interface OrganizationOwnerRow extends RowDataPacket {
  owner_user_id: string | null;
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Autenticação necessária." }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));

    const title = String(body?.title || "Passe de Transmissao ao Vivo").trim();
    const amount = Number(body?.amount ?? 29.9);
    const currencyId = String(body?.currencyId || "BRL").trim().toUpperCase();
    const organizationId =
      typeof body?.organizationId === "number" && body.organizationId > 0
        ? body.organizationId
        : null;
    const passCode = body?.passCode ? String(body.passCode).trim() : null;
    const payerEmail = body?.payerEmail ? String(body.payerEmail).trim() : undefined;

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { ok: false, error: "Valor ('amount') deve ser maior que zero." },
        { status: 400 }
      );
    }
    if (!organizationId || !Number.isInteger(organizationId)) {
      return NextResponse.json(
        { ok: false, error: "Campo 'organizationId' válido e obrigatório." },
        { status: 400 }
      );
    }

    const pool = await getDigestPool();
    const [organizations] = await pool.query<OrganizationOwnerRow[]>(
      `SELECT CAST(owner_user_id AS CHAR) AS owner_user_id
       FROM organizations
       WHERE id = ?
       LIMIT 1`,
      [organizationId]
    );
    if (!organizations[0] || organizations[0].owner_user_id !== user.id) {
      return NextResponse.json(
        { ok: false, error: "Organização não encontrada ou sem permissão para criar o checkout." },
        { status: 403 }
      );
    }

    const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
    const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
    const webhookUrl = process.env.MERCADOPAGO_WEBHOOK_URL;
    if (!accessToken || !webhookSecret || !webhookUrl) {
      return NextResponse.json(
        { ok: false, error: "Checkout indisponível: configure as credenciais e o webhook do Mercado Pago." },
        { status: 503 }
      );
    }
    if (currencyId !== "BRL") {
      return NextResponse.json(
        { ok: false, error: "Este checkout aceita pagamentos somente em BRL." },
        { status: 400 }
      );
    }
    try {
      if (new URL(webhookUrl).protocol !== "https:") {
        return NextResponse.json(
          { ok: false, error: "MERCADOPAGO_WEBHOOK_URL deve usar HTTPS." },
          { status: 500 }
        );
      }
    } catch {
      return NextResponse.json(
        { ok: false, error: "MERCADOPAGO_WEBHOOK_URL inválida." },
        { status: 500 }
      );
    }

    const externalReference = JSON.stringify({
      organizationId,
      passCode,
      ref: `mp_${crypto.randomBytes(6).toString("hex")}`
    });

    const mpResp = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        "X-Idempotency-Key": crypto.randomUUID()
      },
      body: JSON.stringify({
        items: [
          {
            title,
            quantity: 1,
            unit_price: Number(amount.toFixed(2)),
            currency_id: currencyId
          }
        ],
        payer: payerEmail ? { email: payerEmail } : undefined,
        external_reference: externalReference,
        notification_url: webhookUrl
      }),
      signal: AbortSignal.timeout(10000)
    });

    const mpData = await mpResp.json().catch(() => ({}));
    if (!mpResp.ok) {
      return NextResponse.json(
        {
          ok: false,
          provider: "mercadopago",
          error: mpData?.message || "Falha ao criar preferência no Mercado Pago."
        },
        { status: 502 }
      );
    }
    if (typeof mpData?.init_point !== "string" || typeof mpData?.id !== "string") {
      return NextResponse.json(
        { ok: false, provider: "mercadopago", error: "Resposta incompleta do Mercado Pago." },
        { status: 502 }
      );
    }

    await recordAuditLog({
      organizationId,
      action: "mercadopago_preference_created",
      entityType: "payment_preference",
      entityId: String(mpData?.id || externalReference),
      metadata: { amount, currencyId, passCode }
    });

    return NextResponse.json({
      ok: true,
      mode: "live_api",
      provider: "mercadopago",
      preferenceId: mpData?.id,
      initPoint: mpData?.init_point,
      sandboxInitPoint: mpData?.sandbox_init_point,
      passCode,
      organizationId
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao processar checkout do Mercado Pago.";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
