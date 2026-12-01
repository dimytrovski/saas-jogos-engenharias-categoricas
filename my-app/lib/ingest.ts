import "server-only";
import crypto from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getDigestPool } from "@/lib/digest-db";
import {
  LeadValidationError,
  validateLeadInput,
  type CreateLeadInput,
} from "@/lib/business-leads";

/**
 * Ingestão automatizada (webhooks de tráfego/CRM):
 * - Autenticação por token de ingestão (hash SHA-256 no banco, revogável)
 *   OU assinatura HMAC-SHA256 do corpo cru (x-ingest-signature) com
 *   INGEST_WEBHOOK_SECRET. Nenhum segredo tem fallback — ambos obrigatórios
 *   por variável de ambiente.
 * - Idempotência por (source, external_id) em ingest_events — replay seguro.
 * - Escrita 100% via prepared statements.
 * - Rate limit simples em memória por token/IP.
 */

export const INGEST_SOURCES = ["meta_ads", "google_ads", "linkedin", "crm_hubspot", "crm_pipedrive", "custom"] as const;
export type IngestSource = (typeof INGEST_SOURCES)[number];

interface AuthResult {
  source: IngestSource;
}

interface TokenRow extends RowDataPacket {
  id: number;
  scope: "leads" | "costs" | "all";
}

const INGEST_WEBHOOK_SECRET = process.env.INGEST_WEBHOOK_SECRET;
if (!INGEST_WEBHOOK_SECRET || Buffer.byteLength(INGEST_WEBHOOK_SECRET, "utf8") < 32) {
  throw new Error("INGEST_WEBHOOK_SECRET must be configured with at least 32 bytes.");
}

// Rate limit em memória: 30 req/min por chave.
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

export function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= RATE_LIMIT;
}

/** HMAC-SHA256 do corpo cru, comparado em tempo constante. */
export function verifyIngestSignature(rawBody: string, provided: string | null): boolean {
  if (!provided) return false;
  const providedHex = provided.replace(/^sha256=/i, "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) return false;
  const expected = crypto.createHmac("sha256", INGEST_WEBHOOK_SECRET).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(providedHex, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Token de ingestão (Authorization: Bearer <token>), hash SHA-256 procurado no banco. */
export async function verifyIngestToken(authHeader: string | null): Promise<AuthResult | null> {
  if (!authHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader);
  if (!match) return null;
  const token = match[1];
  if (!/^[a-f0-9]{64}$/.test(token)) return null;

  const tokenHash = crypto.createHash("sha256").update(token, "utf8").digest("hex");
  const pool = await getDigestPool();
  const [rows] = await pool
    .execute<TokenRow[]>(
      `SELECT id, scope FROM ingest_tokens WHERE token_hash = ? AND is_active = 1 LIMIT 1`,
      [tokenHash],
    );
  const row = rows[0];
  if (!row) return null;

  // Atualiza last_used_at de forma assíncrona, sem bloquear a resposta.
  void pool.execute(`UPDATE ingest_tokens SET last_used_at = NOW() WHERE id = ?`, [row.id]);

  return { source: row.scope === "leads" ? "crm_hubspot" : "custom" };
}

export function verifyIngestScope(
  scope: "leads" | "costs" | "all",
  required: "leads" | "costs",
): boolean {
  return scope === "all" || scope === required;
}

export interface IngestLeadPayload {
  source: string;
  externalId: string;
  companyName: string;
  contactName: string;
  contactEmail: string;
  segment?: string;
  channel?: string;
  projectType?: string;
  projectNeed: string;
  estimatedBudgetBRL?: number | null;
  estimatedMrrBRL?: number | null;
}

export function validateIngestLead(body: unknown): IngestLeadPayload {
  if (!body || typeof body !== "object") {
    throw new LeadValidationError("Payload inválido.");
  }
  const b = body as Record<string, unknown>;

  const source = INGEST_SOURCES.includes(b.source as IngestSource)
    ? (b.source as IngestSource)
    : (undefined as unknown as IngestSource);
  if (!source) {
    throw new LeadValidationError("Fonte (source) inválida.");
  }

  const externalId = typeof b.externalId === "string" ? b.externalId.trim() : "";
  if (!externalId || externalId.length > 190) {
    throw new LeadValidationError("externalId é obrigatório (até 190 caracteres).");
  }

  const normalized = {
    companyName: b.companyName,
    contactName: b.contactName,
    contactEmail: b.contactEmail,
    segment: b.segment ?? "engenharia_geral",
    channel: b.channel ?? "inbound_content",
    projectType: b.projectType ?? "outro",
    projectNeed: b.projectNeed,
    estimatedBudgetBRL: b.estimatedBudgetBRL ?? null,
    estimatedMrrBRL: b.estimatedMrrBRL ?? null,
  };

  // Reusa a validação estrita do módulo de leads (mesmas regras do formulário).
  validateLeadInput(normalized);

  return {
    source,
    externalId,
    companyName: String(b.companyName).trim().slice(0, 160),
    contactName: String(b.contactName).trim().slice(0, 160),
    contactEmail: String(b.contactEmail).trim().toLowerCase(),
    segment: String(normalized.segment),
    channel: String(normalized.channel),
    projectType: String(normalized.projectType),
    projectNeed: String(b.projectNeed).trim().slice(0, 2000),
    estimatedBudgetBRL:
      normalized.estimatedBudgetBRL === null ? null : Number(normalized.estimatedBudgetBRL),
    estimatedMrrBRL:
      normalized.estimatedMrrBRL === null ? null : Number(normalized.estimatedMrrBRL),
  };
}

/** Idempotência: marca (source, external_id) como processado. Retorna false se já existia. */
export async function markIngestEvent(source: string, externalId: string, rawBody: string): Promise<boolean> {
  const pool = await getDigestPool();
  const payloadHash = crypto.createHash("sha256").update(rawBody, "utf8").digest("hex");
  try {
    await pool.execute<ResultSetHeader>(
      `INSERT INTO ingest_events (source, external_id, payload_hash) VALUES (?, ?, ?)`,
      [source, externalId, payloadHash],
    );
    return true;
  } catch {
    return false; // chave duplicada → evento já processado
  }
}

/** Insere o lead idempotentemente via prepared statement. */
export async function ingestLead(payload: IngestLeadInput): Promise<number> {
  const pool = await getDigestPool();
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO acquisition_leads
       (company_name, segment, channel, status, contact_name, contact_email,
        project_type, project_need, estimated_budget_brl, estimated_mrr_brl, created_at)
     VALUES (?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, NOW())`,
    [
      payload.companyName,
      payload.segment,
      payload.channel,
      payload.contactName,
      payload.contactEmail,
      payload.projectType,
      payload.projectNeed,
      payload.estimatedBudgetBRL,
      payload.estimatedMrrBRL,
    ],
  );
  return result.insertId;
}

export type IngestLeadInput = IngestLeadPayload;

export interface IngestCostPayload {
  source: string;
  externalId: string;
  channel: string;
  amountBRL: number;
  costDate: string;
  campaignName?: string;
  notes?: string;
}

export function validateIngestCost(body: unknown): IngestCostPayload {
  if (!body || typeof body !== "object") {
    throw new LeadValidationError("Payload inválido.");
  }
  const b = body as Record<string, unknown>;

  const source = INGEST_SOURCES.includes(b.source as IngestSource)
    ? (b.source as IngestSource)
    : (undefined as unknown as IngestSource);
  if (!source) throw new LeadValidationError("Fonte (source) inválida.");

  const externalId = typeof b.externalId === "string" ? b.externalId.trim() : "";
  if (!externalId || externalId.length > 190) {
    throw new LeadValidationError("externalId é obrigatório (até 190 caracteres).");
  }

  const amount = Number(b.amountBRL);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new LeadValidationError("amountBRL deve ser um valor positivo.");
  }

  const costDate = typeof b.costDate === "string" ? b.costDate.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(costDate)) {
    throw new LeadValidationError("costDate deve estar no formato AAAA-MM-DD.");
  }

  const channel = ["inbound_content", "outbound_sales", "paid_ads", "event_conference", "referral"]
    .includes(b.channel as string)
    ? String(b.channel)
    : "paid_ads"; // canais de tráfego chegam como paid_ads por padrão de ingestão

  return {
    source,
    externalId,
    channel,
    amountBRL: Math.round(amount * 100) / 100,
    costDate,
    campaignName: typeof b.campaignName === "string" ? b.campaignName.trim().slice(0, 160) : "integração",
    notes: typeof b.notes === "string" ? b.notes.trim().slice(0, 400) : null,
  } as IngestCostPayload;
}

/** Insere o custo idempotentemente (UNIQUE source+external_ref). */
export async function ingestCost(payload: IngestCostPayload): Promise<number> {
  const pool = await getDigestPool();
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO acquisition_costs
       (campaign_name, channel, amount_brl, cost_date, notes, external_ref, source)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      payload.campaignName ?? "integração",
      payload.channel,
      payload.amountBRL,
      payload.costDate,
      payload.notes ?? null,
      payload.externalId,
      payload.source,
    ],
  );
  return result.insertId;
}

export type { CreateLeadInput };
