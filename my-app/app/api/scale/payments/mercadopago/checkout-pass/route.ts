import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getDigestPool } from "@/lib/digest-db";
import { recordAuditLog } from "@/lib/scale-governance";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";

interface OrganizationOwnerRow extends RowDataPacket {
  owner_user_id: string | null;
}

export async function POST(req: NextRequest) {
  let passCode: string | null = null;
  let organizationId: number | null = null;
  let pool: Awaited<ReturnType<typeof getDigestPool>> | null = null;

  try {
    const body = await req.json().catch(() => ({}));

    const user = await getCurrentAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Autenticação necessária." }, { status: 401 });
    }

    const title = String(body?.title || "Passe PPV para transmissão ao vivo").trim().slice(0, 120);
    const amount = Number(body?.amount);
    organizationId =
      typeof body?.organizationId === "number" && body.organizationId > 0
        ? body.organizationId
        : null;
    const durationMinutes =
      typeof body?.durationMinutes === "number" && body.durationMinutes > 0
        ? Math.min(Math.floor(body.durationMinutes), 10080)
        : 180;
    const payerEmail = body?.payerEmail ? String(body.payerEmail).trim() : null;

    if (!organizationId || !Number.isInteger(organizationId)) {
      return NextResponse.json(
        { ok: false, error: "Campo 'organizationId' válido e obrigatório." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(amount) || amount <= 0 || amount > 99999999.99) {
      return NextResponse.json(
        { ok: false, error: "Valor ('amount') deve ser maior que zero." },
        { status: 400 }
      );
    }

    if (payerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail)) {
      return NextResponse.json({ ok: false, error: "E-mail do pagador inválido." }, { status: 400 });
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

    let parsedWebhookUrl: URL;
    try {
      parsedWebhookUrl = new URL(webhookUrl);
    } catch {
      return NextResponse.json({ ok: false, error: "MERCADOPAGO_WEBHOOK_URL inválida." }, { status: 500 });
    }
    if (parsedWebhookUrl.protocol !== "https:") {
      return NextResponse.json(
        { ok: false, error: "MERCADOPAGO_WEBHOOK_URL deve usar HTTPS." },
        { status: 500 }
      );
    }

    pool = await getDigestPool();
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

    passCode = `PASS_${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
    const normalizedAmount = Number(amount.toFixed(2));
    const now = new Date();
    const validUntil = new Date(now.getTime() + durationMinutes * 60 * 1000);
    await pool.query<ResultSetHeader>(
      `INSERT INTO live_access_passes
         (organization_id, pass_code, pass_type, price_brl, starts_at, expires_at, status)
       VALUES (?, ?, 'ppv_event', ?, ?, ?, 'pending')`,
      [organizationId, passCode, normalizedAmount, now, validUntil]
    );

    const externalReference = JSON.stringify({
      organizationId,
      passCode,
      durationMinutes,
      ref: `mp_${crypto.randomUUID()}`
    });
    let mpResp: Response;
    try {
      mpResp = await fetch("https://api.mercadopago.com/checkout/preferences", {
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
              unit_price: normalizedAmount,
              currency_id: "BRL"
            }
          ],
          payer: payerEmail ? { email: payerEmail } : undefined,
          external_reference: externalReference,
          notification_url: webhookUrl
        }),
        signal: AbortSignal.timeout(10000)
      });
    } catch (err) {
      await pool.query(
        `UPDATE live_access_passes SET status = 'revoked' WHERE pass_code = ? AND status = 'pending'`,
        [passCode]
      );
      throw err;
    }

    const mpData = await mpResp.json().catch(() => ({}));
    if (!mpResp.ok || typeof mpData?.init_point !== "string" || typeof mpData?.id !== "string") {
      await pool.query(
        `UPDATE live_access_passes SET status = 'revoked' WHERE pass_code = ? AND status = 'pending'`,
        [passCode]
      );
      return NextResponse.json(
        {
          ok: false,
          provider: "mercadopago",
          error: mpData?.message || "Falha ao criar preferência no Mercado Pago."
        },
        { status: 502 }
      );
    }

    await recordAuditLog({
      organizationId,
      action: "mercadopago_pass_checkout_created",
      entityType: "live_access_pass",
      entityId: passCode,
      metadata: {
        preferenceId: mpData.id,
        amount: normalizedAmount,
        currencyId: "BRL",
        durationMinutes
      }
    });

    return NextResponse.json({
      ok: true,
      provider: "mercadopago",
      mode: "live_api",
      preferenceId: mpData.id,
      initPoint: mpData.init_point,
      passCode,
      passStatus: "pending",
      validFrom: now.toISOString(),
      validUntil: validUntil.toISOString()
    });
  } catch (err) {
    if (passCode && pool) {
      await pool.query(
        `UPDATE live_access_passes SET status = 'revoked' WHERE pass_code = ? AND status = 'pending'`,
        [passCode]
      );
    }
    const msg = err instanceof Error ? err.message : "Erro ao iniciar checkout de passe.";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
