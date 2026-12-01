import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  ingestCost,
  markIngestEvent,
  validateIngestCost,
  verifyIngestSignature,
  verifyIngestToken,
} from "@/lib/ingest";
import { LeadValidationError } from "@/lib/business-leads";

export const runtime = "nodejs";

/**
 * Webhook de ingestão de custos de aquisição — plataformas de tráfego
 * (Meta Ads, Google Ads, LinkedIn Ads) empurram gastos diários.
 * Idempotência garantida por UNIQUE (source, external_ref).
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const authHeader = req.headers.get("authorization");
  const sigHeader = req.headers.get("x-ingest-signature");

  if (!checkRateLimit(ip)) {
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
    const payload = validateIngestCost(body);

    const firstTime = await markIngestEvent(payload.source, payload.externalId, rawBody);
    if (!firstTime) {
      return NextResponse.json(
        { ok: true, duplicate: true, externalId: payload.externalId },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const costId = await ingestCost(payload);
    return NextResponse.json(
      { ok: true, duplicate: false, costId, externalId: payload.externalId },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof LeadValidationError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[POST /api/ingest/cost] Falha na ingestão.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { ok: false, error: "Falha ao processar o custo." },
      { status: 503 },
    );
  }
}
