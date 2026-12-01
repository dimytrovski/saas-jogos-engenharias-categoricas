import { NextRequest, NextResponse } from "next/server";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import crypto from "node:crypto";
import { isIP } from "node:net";
import { getDigestPool } from "@/lib/digest-db";
import { recordAuditLog } from "@/lib/scale-governance";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";

interface EndpointRow extends RowDataPacket {
  id: number;
  organization_id: number | null;
  target_url: string;
  event_types: string;
  is_active: number;
  last_status_code: number | null;
  last_triggered_at: string | null;
  created_at: string;
}

interface DeliveryRow extends RowDataPacket {
  id: number;
  webhook_id: number | null;
  event_type: string;
  target_url: string;
  response_status: number | null;
  delivered: number;
  created_at: string;
}

interface OrganizationOwnerRow extends RowDataPacket {
  owner_user_id: string | null;
}

async function userOwnsOrganization(organizationId: number, userId: string): Promise<boolean> {
  const pool = await getDigestPool();
  const [organizations] = await pool.query<OrganizationOwnerRow[]>(
    `SELECT CAST(owner_user_id AS CHAR) AS owner_user_id
     FROM organizations
     WHERE id = ?
     LIMIT 1`,
    [organizationId]
  );
  return organizations[0]?.owner_user_id === userId;
}

function isLocalAddress(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }

  const version = isIP(host);
  if (version === 4) {
    const [first, second] = host.split(".").map(Number);
    return (
      first === 0 ||
      first === 10 ||
      first === 127 ||
      (first === 169 && second === 254) ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      (first === 100 && second >= 64 && second <= 127) ||
      first >= 224
    );
  }
  if (version === 6) {
    return (
      host === "::" ||
      host === "::1" ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe8") ||
      host.startsWith("fe9") ||
      host.startsWith("fea") ||
      host.startsWith("feb")
    );
  }
  return false;
}

function parseWebhookTarget(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (url.port && url.port !== "443") ||
      isLocalAddress(url.hostname)
    ) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const user = await getCurrentAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Autenticação necessária." }, { status: 401 });
  }

  const organizationId = Number(req.nextUrl.searchParams.get("organizationId"));
  if (!Number.isInteger(organizationId) || organizationId <= 0) {
    return NextResponse.json({ ok: false, error: "organizationId válido é obrigatório." }, { status: 400 });
  }
  if (!(await userOwnsOrganization(organizationId, user.id))) {
    return NextResponse.json({ ok: false, error: "Sem permissão para esta organização." }, { status: 403 });
  }

  try {
    const pool = await getDigestPool();
    const [endpoints] = await pool.query<EndpointRow[]>(
      `SELECT id, organization_id, target_url, event_types, is_active, last_status_code, last_triggered_at, created_at
       FROM webhook_endpoints
       WHERE organization_id = ?
       ORDER BY id DESC
       LIMIT 25`,
      [organizationId]
    );
    const [deliveries] = await pool.query<DeliveryRow[]>(
      `SELECT d.id, d.webhook_id, d.event_type, d.target_url, d.response_status, d.delivered, d.created_at
       FROM webhook_deliveries d
       INNER JOIN webhook_endpoints e ON e.id = d.webhook_id
       WHERE e.organization_id = ?
       ORDER BY d.id DESC
       LIMIT 25`,
      [organizationId]
    );

    return NextResponse.json({
      ok: true,
      endpointsCount: endpoints.length,
      deliveriesCount: deliveries.length,
      endpoints,
      deliveries
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao consultar webhooks";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Autenticação necessária." }, { status: 401 });
    }

    const body = await req.json();
    const mode = body?.mode === "dispatch" ? "dispatch" : "register";
    const pool = await getDigestPool();
    const organizationId =
      typeof body?.organizationId === "number" ? body.organizationId : Number(body?.organizationId);

    if (!Number.isInteger(organizationId) || organizationId <= 0) {
      return NextResponse.json({ ok: false, error: "organizationId válido é obrigatório." }, { status: 400 });
    }
    if (!(await userOwnsOrganization(organizationId, user.id))) {
      return NextResponse.json({ ok: false, error: "Sem permissão para esta organização." }, { status: 403 });
    }

    if (mode === "register") {
      const targetUrl = parseWebhookTarget(body?.targetUrl);
      if (!targetUrl) {
        return NextResponse.json(
          { ok: false, error: "targetUrl deve ser HTTPS e não pode apontar para um endereço local." },
          { status: 400 }
        );
      }
      const eventTypes = String(body?.eventTypes || "subscription.activated,subscription.canceled").trim();

      const [res] = await pool.query<ResultSetHeader>(
        `INSERT INTO webhook_endpoints (organization_id, target_url, event_types, is_active)
         VALUES (?, ?, ?, 1)`,
        [organizationId, targetUrl, eventTypes]
      );
      const webhookId = Number(res.insertId);

      await recordAuditLog({
        organizationId,
        action: "webhook_endpoint_registered",
        entityType: "webhook_endpoint",
        entityId: webhookId,
        metadata: { targetUrl, eventTypes }
      });

      return NextResponse.json({
        ok: true,
        mode: "register",
        webhook: { id: webhookId, targetUrl, eventTypes, active: true }
      });
    }

    // mode === "dispatch"
    const webhookSecret = process.env.WEBHOOK_SIGNING_SECRET;
    if (!webhookSecret || Buffer.byteLength(webhookSecret, "utf8") < 32) {
      return NextResponse.json({ ok: false, error: "WEBHOOK_SIGNING_SECRET não configurado corretamente." }, { status: 503 });
    }
    const eventType = String(body?.eventType || "subscription.activated").trim();
    const payload =
      body?.payload && typeof body.payload === "object"
        ? body.payload
        : { event: eventType, timestamp: new Date().toISOString() };
    const eventId = crypto.randomUUID();
    const serializedPayload = JSON.stringify({ eventType, data: payload });
    const signature = crypto.createHmac("sha256", webhookSecret).update(serializedPayload).digest("hex");

    const [endpoints] = await pool.query<EndpointRow[]>(
      `SELECT id, organization_id, target_url, event_types, is_active
       FROM webhook_endpoints
       WHERE is_active = 1 AND organization_id = ?
       ORDER BY id DESC
       LIMIT 10`,
      [organizationId]
    );

    const results: Array<{
      webhookId: number;
      targetUrl: string;
      delivered: boolean;
      statusCode: number | null;
    }> = [];

    for (const ep of endpoints) {
      let delivered = false;
      let statusCode: number | null = null;

      try {
        const targetUrl = parseWebhookTarget(ep.target_url);
        if (!targetUrl) {
          throw new Error("Webhook target is not an allowed public HTTPS URL.");
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const resp = await fetch(targetUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-SaaS-Event": eventType,
            "X-Webhook-Event-Id": eventId,
            "X-Webhook-Signature": `sha256=${signature}`
          },
          body: serializedPayload,
          signal: controller.signal
        });
        clearTimeout(timer);
        statusCode = resp.status;
        delivered = resp.ok;
      } catch {
        delivered = false;
        statusCode = null;
      }

      await pool.query(
        `INSERT INTO webhook_deliveries (webhook_id, event_type, target_url, payload_json, response_status, delivered)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          ep.id,
          eventType,
          ep.target_url,
          JSON.stringify(payload),
          statusCode,
          delivered ? 1 : 0
        ]
      );

      await pool.query(
        `UPDATE webhook_endpoints
         SET last_status_code = ?, last_triggered_at = NOW()
         WHERE id = ?`,
        [statusCode, ep.id]
      );

      await recordAuditLog({
        organizationId: ep.organization_id,
        action: "webhook_event_dispatched",
        entityType: "webhook_delivery",
        entityId: ep.id,
        metadata: { eventType, targetUrl: ep.target_url, statusCode, delivered }
      });

      results.push({
        webhookId: ep.id,
        targetUrl: ep.target_url,
        delivered,
        statusCode
      });
    }

    return NextResponse.json({
      ok: true,
      mode: "dispatch",
      eventType,
      endpointsProcessed: results.length,
      results
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao processar webhook";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
