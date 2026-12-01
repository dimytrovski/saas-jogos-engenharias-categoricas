import type { TenantContext, TenantRole, TenantScopedRecord } from "@/shared/types/tenant";

export class TenantScopeError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = "TenantScopeError";
    this.statusCode = statusCode;
  }
}

export function assertTenantContext(ctx: Partial<TenantContext> | null | undefined): TenantContext {
  if (!ctx?.tenantId || typeof ctx.tenantId !== "string" || ctx.tenantId.trim() === "") {
    throw new TenantScopeError("Contexto de tenant ausente ou inválido.", 400);
  }
  if (!ctx.userId || typeof ctx.userId !== "string" || ctx.userId.trim() === "") {
    throw new TenantScopeError("Identidade de usuário ausente no contexto do tenant.", 401);
  }

  return {
    tenantId: ctx.tenantId.trim(),
    userId: ctx.userId.trim(),
    requestId: ctx.requestId?.trim() || crypto.randomUUID(),
    role: ctx.role ?? "viewer",
  };
}

export function assertRecordBelongsToTenant<T extends TenantScopedRecord>(
  record: T,
  ctx: TenantContext
): T {
  const validCtx = assertTenantContext(ctx);
  if (record.tenantId !== validCtx.tenantId) {
    throw new TenantScopeError(
      `Acesso negado: registro fora do escopo do tenant ${validCtx.tenantId}.`,
      403
    );
  }
  return record;
}

export function assertTenantRole(ctx: TenantContext, allowedRoles: TenantRole[]): void {
  const validCtx = assertTenantContext(ctx);
  if (!allowedRoles.includes(validCtx.role)) {
    throw new TenantScopeError(
      `Permissão insuficiente (${validCtx.role}) para esta operação no tenant.`,
      403
    );
  }
}
