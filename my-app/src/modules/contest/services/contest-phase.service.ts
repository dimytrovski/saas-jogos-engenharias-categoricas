import {
  assertRecordBelongsToTenant,
  assertTenantContext,
  assertTenantRole,
} from "@/core/tenant/tenant-guard";
import type { TenantContext, TenantScopedRecord } from "@/shared/types/tenant";

export type ContestPhase = "inscricoes" | "votacao" | "resultados";

export interface ContestStateRecord extends TenantScopedRecord {
  contestId: string;
  title: string;
  phase: ContestPhase;
  updatedAt: string;
  updatedBy: string;
}

const VALID_TRANSITIONS: Record<ContestPhase, ContestPhase[]> = {
  inscricoes: ["votacao", "resultados"],
  votacao: ["resultados", "inscricoes"],
  resultados: ["inscricoes"],
};

export class ContestPhaseService {
  public getContestState(record: ContestStateRecord, ctx: TenantContext): ContestStateRecord {
    assertRecordBelongsToTenant(record, ctx);
    return record;
  }

  public advancePhase(
    record: ContestStateRecord,
    nextPhase: ContestPhase,
    ctx: TenantContext
  ): ContestStateRecord {
    const validCtx = assertTenantContext(ctx);
    assertTenantRole(validCtx, ["owner", "admin", "curator"]);
    const scopedRecord = assertRecordBelongsToTenant(record, validCtx);

    if (scopedRecord.phase === nextPhase) {
      return scopedRecord;
    }

    const allowedNext = VALID_TRANSITIONS[scopedRecord.phase] ?? [];
    if (!allowedNext.includes(nextPhase)) {
      throw new Error(
        `Transição de fase inválida de "${scopedRecord.phase}" para "${nextPhase}".`
      );
    }

    return {
      ...scopedRecord,
      phase: nextPhase,
      updatedAt: new Date().toISOString(),
      updatedBy: validCtx.userId,
    };
  }
}
