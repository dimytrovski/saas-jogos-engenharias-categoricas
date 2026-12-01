import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { RowDataPacket } from "mysql2/promise";
import { getDigestPool } from "@/lib/digest-db";

interface ExistingAuditRow extends RowDataPacket {
  id: number;
}

interface LockRow extends RowDataPacket {
  acquired: number | null;
}

function verifyHmacSignature(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader || !/^sha256=[0-9a-f]{64}$/i.test(signatureHeader)) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const provided = signatureHeader.slice("sha256=".length);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(provided, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.WEBHOOK_SIGNING_SECRET;
    if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
      return NextResponse.json(
        { ok: false, error: "WEBHOOK_SIGNING_SECRET não configurado corretamente." },
        { status: 503 }
      );
    }

    const contentLength = Number(req.headers.get("content-length") || 0);
    if (contentLength > 65536) {
      return NextResponse.json({ ok: false, error: "Payload excede o limite permitido." }, { status: 413 });
    }
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("x-webhook-signature");

    if (!verifyHmacSignature(rawBody, signatureHeader, secret)) {
      return NextResponse.json(
        { ok: false, code: "INVALID_SIGNATURE", error: "Assinatura de webhook invalida." },
        { status: 401 }
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ ok: false, error: "Payload JSON inválido." }, { status: 400 });
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ ok: false, error: "Payload JSON inválido." }, { status: 400 });
    }
    const body = parsed as Record<string, unknown>;
    const eventId = String(
      body.eventId || req.headers.get("x-webhook-event-id") || ""
    ).trim();
    const eventType = String(body.eventType || "payment.succeeded").trim();
    const organizationId =
      typeof body.organizationId === "number" && Number.isInteger(body.organizationId) && body.organizationId > 0
        ? body.organizationId
        : null;

    if (!eventId || eventId.length > 200 || !/^[\w.:-]+$/.test(eventId)) {
      return NextResponse.json(
        { ok: false, code: "MISSING_EVENT_ID", error: "Campo 'eventId' e obrigatorio para idempotencia." },
        { status: 400 }
      );
    }

    const pool = await getDigestPool();
    const connection = await pool.getConnection();
    const lockName = `inbound:${crypto.createHash("sha256").update(eventId).digest("hex").slice(0, 55)}`;
    try {
      const [locks] = await connection.query<LockRow[]>(
        "SELECT GET_LOCK(?, 10) AS acquired",
        [lockName]
      );
      if (Number(locks[0]?.acquired) !== 1) {
        return NextResponse.json(
          { ok: false, error: "Não foi possível adquirir o bloqueio de idempotência." },
          { status: 503 }
        );
      }

      const [existing] = await connection.query<ExistingAuditRow[]>(
        `SELECT id
         FROM audit_logs
         WHERE action = 'inbound_webhook_processed'
           AND entity_id = ?
         LIMIT 1`,
        [eventId]
      );
      if (existing.length > 0) {
        return NextResponse.json({
          ok: true,
          duplicate: true,
          eventId,
          message: "Evento ja registado na auditoria (idempotencia aplicada)."
        });
      }

      await connection.query(
        `INSERT INTO audit_logs (organization_id, actor_email, action, entity_type, entity_id, metadata_json)
         VALUES (?, NULL, 'inbound_webhook_processed', 'webhook_event', ?, ?)`,
        [organizationId, eventId, JSON.stringify({ eventType, organizationId })]
      );
    } finally {
      try {
        await connection.query("SELECT RELEASE_LOCK(?)", [lockName]);
      } finally {
        connection.release();
      }
    }

    return NextResponse.json({
      ok: true,
      duplicate: false,
      eventId,
      eventType,
      processed: true
    });
  } catch (err) {
    console.error("[POST /api/scale/webhooks/inbound] Webhook processing failed.", {
      errorName: err instanceof Error ? err.name : "UnknownError",
    });
    return NextResponse.json({ ok: false, error: "Erro ao processar webhook de entrada." }, { status: 500 });
  }
}
