import { TenantScopeError } from "@/core/tenant/tenant-guard";
import {
  ContestPhaseService,
  type ContestPhase,
  type ContestStateRecord,
} from "@/modules/contest/services/contest-phase.service";
import type { TenantContext, TenantRole } from "@/shared/types/tenant";

const service = new ContestPhaseService();

// Store em memória por tenantId para validação rápida (substituir por MariaDB em produção)
const contestStore = new Map<string, ContestStateRecord>();

function getOrSeedContest(tenantId: string): ContestStateRecord {
  const existing = contestStore.get(tenantId);
  if (existing) return existing;

  const seeded: ContestStateRecord = {
    tenantId,
    contestId: `contest-${tenantId}-01`,
    title: "Concurso de Artistas Digitais SynStrom",
    phase: "inscricoes",
    updatedAt: new Date().toISOString(),
    updatedBy: "system-seed",
  };
  contestStore.set(tenantId, seeded);
  return seeded;
}

export function extractTenantContextFromHeaders(headers: Headers): TenantContext {
  const tenantId = headers.get("x-tenant-id") ?? "";
  const userId = headers.get("x-user-id") ?? "";
  const requestId = headers.get("x-request-id") ?? crypto.randomUUID();
  const role = (headers.get("x-tenant-role") as TenantRole | null) ?? "viewer";

  return { tenantId, userId, requestId, role };
}

export function handleGetContestPhase(headers: Headers) {
  const ctx = extractTenantContextFromHeaders(headers);
  const current = getOrSeedContest(ctx.tenantId || "missing");
  return service.getContestState(current, ctx);
}

export function handleAdvanceContestPhase(headers: Headers, nextPhase: ContestPhase) {
  const ctx = extractTenantContextFromHeaders(headers);
  const current = getOrSeedContest(ctx.tenantId || "missing");
  const updated = service.advancePhase(current, nextPhase, ctx);
  contestStore.set(updated.tenantId, updated);
  return updated;
}

export function mapDomainError(error: unknown): { status: number; message: string } {
  if (error instanceof TenantScopeError) {
    return { status: error.statusCode, message: error.message };
  }
  if (error instanceof Error) {
    return { status: 400, message: error.message };
  }
  return { status: 500, message: "Erro interno ao processar fase do concurso." };
}
