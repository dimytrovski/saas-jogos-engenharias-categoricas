import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getDigestPool } from "@/lib/digest-db";

/**
 * Leads de qualificação B2B (engenharias ultra-especializadas).
 * Sem fallbacks: DB_HOST/DB_USER/DB_PASSWORD/DB_NAME/DB_PORT obrigatórios
 * (getDigestPool já lança se ausentes). Toda escrita usa prepared statements.
 */

export const LEAD_CHANNELS = [
  "inbound_content",
  "outbound_sales",
  "paid_ads",
  "event_conference",
  "referral",
] as const;

export const PROJECT_TYPES = [
  "consultoria_especializada",
  "projeto_executivo",
  "diagnostico_tecnico",
  "software_energometria",
  "outro",
] as const;

export const SEGMENTS = [
  "engenharia_geral",
  "energia_solar",
  "hidrica_saneamento",
  "estrutural_construcao",
  "ambiental_esg",
  "petroleo_gas",
  "mineração",
  "outro",
] as const;

export type LeadChannel = (typeof LEAD_CHANNELS)[number];
export type ProjectType = (typeof PROJECT_TYPES)[number];
export type LeadSegment = (typeof SEGMENTS)[number];

export interface CreateLeadInput {
  companyName: string;
  segment: LeadSegment;
  channel: LeadChannel;
  contactName: string;
  contactEmail: string;
  projectType: ProjectType;
  projectNeed: string;
  estimatedBudgetBRL: number | null;
  estimatedMrrBRL: number | null;
  createdByUserId: string;
}

export interface LeadRecord {
  id: number;
  companyName: string;
  segment: string;
  channel: string;
  status: string;
  contactName: string | null;
  contactEmail: string | null;
  projectType: string | null;
  projectNeed: string | null;
  estimatedBudgetBRL: number | null;
  estimatedMrrBRL: number | null;
  firstTouchAt: string;
}

interface LeadRow extends RowDataPacket {
  id: number;
  company_name: string;
  segment: string;
  channel: string;
  status: string;
  contact_name: string | null;
  contact_email: string | null;
  project_type: string | null;
  project_need: string | null;
  estimated_budget_brl: string | null;
  estimated_mrr_brl: string | null;
  first_touch_at: string | Date;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_MAX = 160;
const NEED_MAX = 2000;

export class LeadValidationError extends Error {
  public readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = "LeadValidationError";
  }
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function optionalMoney(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

export function validateLeadInput(body: unknown): CreateLeadInput {
  if (!body || typeof body !== "object") {
    throw new LeadValidationError("Corpo da requisição inválido.");
  }
  const b = body as Record<string, unknown>;

  const companyName = cleanText(b.companyName, NAME_MAX);
  if (companyName.length < 2) {
    throw new LeadValidationError("Nome da empresa é obrigatório (mínimo 2 caracteres).");
  }

  const contactName = cleanText(b.contactName, NAME_MAX);
  if (contactName.length < 2) {
    throw new LeadValidationError("Nome do contato é obrigatório.");
  }

  const contactEmail = cleanText(b.contactEmail, 190).toLowerCase();
  if (!EMAIL_RE.test(contactEmail) || contactEmail.length > 190) {
    throw new LeadValidationError("E-mail do contato inválido.");
  }

  const segment = SEGMENTS.includes(b.segment as LeadSegment)
    ? (b.segment as LeadSegment)
    : (undefined as unknown as LeadSegment);
  if (!segment) {
    throw new LeadValidationError("Segmento inválido.");
  }

  const channel = LEAD_CHANNELS.includes(b.channel as LeadChannel)
    ? (b.channel as LeadChannel)
    : (undefined as unknown as LeadChannel);
  if (!channel) {
    throw new LeadValidationError("Canal de aquisição inválido.");
  }

  const projectType = PROJECT_TYPES.includes(b.projectType as ProjectType)
    ? (b.projectType as ProjectType)
    : (undefined as unknown as ProjectType);
  if (!projectType) {
    throw new LeadValidationError("Tipo de projeto inválido.");
  }

  const projectNeed = cleanText(b.projectNeed, NEED_MAX);
  if (projectNeed.length < 10) {
    throw new LeadValidationError(
      "Descreva a necessidade do projeto com pelo menos 10 caracteres.",
    );
  }

  return {
    companyName,
    segment,
    channel,
    contactName,
    contactEmail,
    projectType,
    projectNeed,
    estimatedBudgetBRL: optionalMoney(b.estimatedBudgetBRL),
    estimatedMrrBRL: optionalMoney(b.estimatedMrrBRL),
    createdByUserId: "",
  };
}

export async function createLead(
  input: CreateLeadInput,
  createdByUserId: string,
): Promise<LeadRecord> {
  const pool = await getDigestPool();
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO acquisition_leads
       (company_name, segment, channel, status, contact_name, contact_email,
        project_type, project_need, estimated_budget_brl, estimated_mrr_brl,
        created_by_user_id, created_at)
     VALUES (?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [
      input.companyName,
      input.segment,
      input.channel,
      input.contactName,
      input.contactEmail,
      input.projectType,
      input.projectNeed,
      input.estimatedBudgetBRL,
      input.estimatedMrrBRL,
      createdByUserId,
    ],
  );

  const id = result.insertId;
  return {
    id,
    companyName: input.companyName,
    segment: input.segment,
    channel: input.channel,
    status: "new",
    contactName: input.contactName,
    contactEmail: input.contactEmail,
    projectType: input.projectType,
    projectNeed: input.projectNeed,
    estimatedBudgetBRL: input.estimatedBudgetBRL,
    estimatedMrrBRL: input.estimatedMrrBRL,
    firstTouchAt: new Date().toISOString(),
  };
}

export async function listRecentLeads(limit = 20): Promise<LeadRecord[]> {
  const pool = await getDigestPool();
  const safeLimit = Number.isInteger(limit) && limit >= 1 && limit <= 100 ? limit : 20;
  const [rows] = await pool.query<LeadRow[]>(
    `SELECT id, company_name, segment, channel, status, contact_name,
            contact_email, project_type, project_need,
            estimated_budget_brl, estimated_mrr_brl, first_touch_at
     FROM acquisition_leads
     ORDER BY id DESC
     LIMIT ${safeLimit}`,
  );
  return rows.map((r) => ({
    id: r.id,
    companyName: r.company_name,
    segment: r.segment,
    channel: r.channel,
    status: r.status,
    contactName: r.contact_name,
    contactEmail: r.contact_email,
    projectType: r.project_type,
    projectNeed: r.project_need,
    estimatedBudgetBRL: r.estimated_budget_brl !== null ? Number(r.estimated_budget_brl) : null,
    estimatedMrrBRL: r.estimated_mrr_brl !== null ? Number(r.estimated_mrr_brl) : null,
    firstTouchAt: typeof r.first_touch_at === "string" ? r.first_touch_at : r.first_touch_at.toISOString(),
  }));
}
