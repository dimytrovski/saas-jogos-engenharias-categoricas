import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getDigestPool } from "@/lib/digest-db";
import { recordAuditLog } from "@/lib/scale-governance";

interface MercadoPagoPayment {
  id?: string | number;
  status?: string;
  currency_id?: string;
  transaction_amount?: number;
  external_reference?: string;
}

interface ExternalReference {
  organizationId?: unknown;
  passCode?: unknown;
  durationMinutes?: unknown;
}

interface PaymentEventRow extends RowDataPacket {
  payment_id: string;
}

interface PassRow extends RowDataPacket {
  id: number;
  organization_id: string;
  pass_code: string;
  price_brl: string | number;
  status: string;
}

function isMercadoPagoSignatureValid(
  dataId: string,
  requestId: string | null,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!requestId || !signatureHeader) return false;

  const parts = new Map<string, string>();
  for (const part of signatureHeader.split(",")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    parts.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
  }

  const timestamp = parts.get("ts");
  const providedHex = parts.get("v1");
  if (!timestamp || !/^\d+$/.test(timestamp) || !providedHex || !/^[0-9a-f]{64}$/i.test(providedHex)) {
    return false;
  }

  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${timestamp};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest();
  const provided = Buffer.from(providedHex, "hex");
  return expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
}

function parsePassReference(value: string | undefined): {
  organizationId: number;
  passCode: string;
  durationMinutes: number;
} | null {
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as ExternalReference;
    const organizationId = Number(parsed.organizationId);
    const passCode = typeof parsed.passCode === "string" ? parsed.passCode.trim() : "";
    const durationMinutes = Number(parsed.durationMinutes);
    if (
      !Number.isInteger(organizationId) ||
      organizationId <= 0 ||
      !passCode ||
      !Number.isInteger(durationMinutes) ||
      durationMinutes <= 0 ||
      durationMinutes > 10080
    ) {
      return null;
    }

    return { organizationId, passCode, durationMinutes };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!webhookSecret || !accessToken) {
    return NextResponse.json(
      { ok: false, error: "Webhook Mercado Pago não configurado." },
      { status: 503 }
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Payload JSON inválido." }, { status: 400 });
  }

  const url = new URL(req.url);
  const data = payload.data && typeof payload.data === "object"
    ? (payload.data as Record<string, unknown>)
    : {};
  const dataId = String(url.searchParams.get("data.id") || url.searchParams.get("id") || data.id || "").trim();
  const notificationType = String(payload.type || url.searchParams.get("type") || url.searchParams.get("topic") || "");
  const requestId = req.headers.get("x-request-id");
  if (!dataId || !/^\d+$/.test(dataId)) {
    return NextResponse.json({ ok: false, error: "Identificador de pagamento inválido." }, { status: 400 });
  }

  if (
    !isMercadoPagoSignatureValid(
      dataId,
      requestId,
      req.headers.get("x-signature"),
      webhookSecret
    )
  ) {
    return NextResponse.json({ ok: false, error: "Assinatura Mercado Pago inválida." }, { status: 401 });
  }

  if (notificationType && notificationType !== "payment") {
    return NextResponse.json({ ok: true, ignored: true, reason: "unsupported_notification_type" });
  }

  let paymentResponse: Response;
  try {
    paymentResponse = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10000)
      }
    );
  } catch {
    return NextResponse.json({ ok: false, error: "Falha ao consultar o pagamento." }, { status: 502 });
  }

  if (!paymentResponse.ok) {
    return NextResponse.json({ ok: false, error: "Mercado Pago não confirmou o pagamento." }, { status: 502 });
  }

  const payment = (await paymentResponse.json()) as MercadoPagoPayment;
  const paymentId = String(payment.id || "");
  if (paymentId !== dataId) {
    return NextResponse.json({ ok: false, error: "Identidade do pagamento não corresponde." }, { status: 502 });
  }

  if (payment.status !== "approved") {
    return NextResponse.json({
      ok: true,
      received: true,
      activated: false,
      paymentStatus: payment.status || "unknown"
    });
  }

  const passReference = parsePassReference(payment.external_reference);
  if (!passReference) {
    return NextResponse.json({ ok: true, received: true, activated: false, ignored: true });
  }

  const paidCents = Math.round(Number(payment.transaction_amount) * 100);
  if (!Number.isFinite(paidCents) || payment.currency_id !== "BRL") {
    return NextResponse.json({ ok: true, received: true, activated: false, ignored: true });
  }

  const pool = await getDigestPool();
  const connection = await pool.getConnection();
  let activated = false;
  let duplicate = false;
  try {
    await connection.beginTransaction();

    const [events] = await connection.query<PaymentEventRow[]>(
      `SELECT payment_id FROM mercadopago_payment_events WHERE payment_id = ? FOR UPDATE`,
      [paymentId]
    );
    if (events.length > 0) {
      duplicate = true;
      await connection.commit();
    } else {
      const [passes] = await connection.query<PassRow[]>(
        `SELECT id, organization_id, pass_code, price_brl, status
         FROM live_access_passes
         WHERE pass_code = ? AND organization_id = ?
         LIMIT 1
         FOR UPDATE`,
        [passReference.passCode, passReference.organizationId]
      );
      const pass = passes[0];
      if (
        !pass ||
        pass.status !== "pending" ||
        Math.round(Number(pass.price_brl) * 100) !== paidCents
      ) {
        await connection.rollback();
        return NextResponse.json({
          ok: true,
          received: true,
          activated: false,
          ignored: true,
          reason: "payment_does_not_match_pending_pass"
        });
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + passReference.durationMinutes * 60 * 1000);
      await connection.query<ResultSetHeader>(
        `INSERT INTO mercadopago_payment_events
           (payment_id, organization_id, pass_code, transaction_amount, currency_id)
         VALUES (?, ?, ?, ?, ?)`,
        [
          paymentId,
          passReference.organizationId,
          passReference.passCode,
          Number(payment.transaction_amount),
          payment.currency_id
        ]
      );
      const [update] = await connection.query<ResultSetHeader>(
        `UPDATE live_access_passes
         SET status = 'active', starts_at = ?, expires_at = ?
         WHERE id = ? AND status = 'pending'`,
        [now, expiresAt, pass.id]
      );
      if (update.affectedRows !== 1) {
        await connection.rollback();
        return NextResponse.json({
          ok: true,
          received: true,
          activated: false,
          ignored: true,
          reason: "pass_no_longer_pending"
        });
      }
      await connection.commit();
      activated = true;
    }
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  if (activated) {
    await recordAuditLog({
      organizationId: passReference.organizationId,
      action: "mercadopago_pass_payment_approved",
      entityType: "live_access_pass",
      entityId: passReference.passCode,
      metadata: { paymentId, amount: Number(payment.transaction_amount), currencyId: payment.currency_id }
    });
  }

  return NextResponse.json({ ok: true, received: true, activated, duplicate });
}
