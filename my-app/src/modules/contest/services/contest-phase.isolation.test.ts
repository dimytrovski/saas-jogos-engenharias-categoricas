import assert from "node:assert/strict";
import { TenantScopeError } from "@/core/tenant/tenant-guard";
import {
  ContestPhaseService,
  type ContestStateRecord,
} from "@/modules/contest/services/contest-phase.service";
import type { TenantContext } from "@/shared/types/tenant";

const service = new ContestPhaseService();

const tenantARecord: ContestStateRecord = {
  tenantId: "tenant-alpha",
  contestId: "contest-001",
  title: "Edição Alpha",
  phase: "inscricoes",
  updatedAt: "2026-11-23T15:00:00.000Z",
  updatedBy: "user-alpha-1",
};

const tenantACurator: TenantContext = {
  tenantId: "tenant-alpha",
  userId: "user-alpha-1",
  requestId: "req-1",
  role: "curator",
};

const tenantBAdmin: TenantContext = {
  tenantId: "tenant-beta",
  userId: "user-beta-1",
  requestId: "req-2",
  role: "admin",
};

// 1. Tenant A avança a própria fase com sucesso
const updated = service.advancePhase(tenantARecord, "votacao", tenantACurator);
assert.equal(updated.phase, "votacao");

// 2. Tenant B NÃO pode ler nem alterar o concurso do Tenant A
assert.throws(
  () => service.getContestState(tenantARecord, tenantBAdmin),
  TenantScopeError
);
assert.throws(
  () => service.advancePhase(tenantARecord, "resultados", tenantBAdmin),
  TenantScopeError
);

console.log("Isolamento multi-tenant validado com sucesso!");
