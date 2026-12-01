import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  ingestLead,
  markIngestEvent,
  validateIngestLead,
  verifyIngestSignature,
  verifyIngestToken,
} from "@/lib/ingest";
import { LeadValidationError } from "@/lib/business-leads";

export const runtime = "nodejs";

/**
 * Webhook de ingestão de leads — ferramentas de tráfego/CRM (Meta Ads,
 * Google Ads, LinkedIn, HubSpot, Pipedrive).
 *
 * Autenticação (uma das duas, nunca ambas ausentes):
 *  - Authorization: Bearer <ingest_token>  (hash SHA-256 no banco)
 *  - x-ingest-signature: sha256=HMAC(body, INGEST_WEBHOOK_SECRET)
 *
 * Idempotência: (source, externalId) — replay devolve 200 já-processado.
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const authHeader = req.headers.get("authorization");
  const sigHeader = req.headers.get("x-ingest-signature");

  const rateKey = ip;
  if (!checkRateLimit(rateKey)) {
    return NextResponse.json(
      { ok: false, error: "Muitas requisições." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  const viaToken = await verifyIngestToken(authHeader);
  const viaSignature = verifyIngestSignature(rawBody, sigHeader);

  if (!viaToken && !viaSignature) {
    return NextResponse.json(
      { ok: false, error: "Autenticação de ingestão ausente ou inválida." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const body: unknown = JSON.parse(rawBody);
    const payload = validateIngestLead(body);

    const firstTime = await markIngestEvent(payload.source, payload.externalId, rawBody);
    if (!firstTime) {
      return NextResponse.json(
        { ok: true, duplicate: true, externalId: payload.externalId },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const leadId = await ingestLead(payload);
    return NextResponse.json(
      { ok: true, duplicate: false, leadId, externalId: payload.externalId },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof LeadValidationError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[POST /api/ingest/lead] Falha na ingestão.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { ok: false, error: "Falha ao processar o lead." },
      { status: 503 },
    );
  }
}
