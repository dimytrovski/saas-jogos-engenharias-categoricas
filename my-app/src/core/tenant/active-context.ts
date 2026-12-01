import type { TenantRole } from "@/shared/types/tenant";

export interface ActiveSessionContext {
  tenantId: string;
  userId: string;
  role: TenantRole;
}

const VALID_ROLES: TenantRole[] = ["owner", "admin", "curator", "producer", "viewer"];

export function resolveActiveContext(params?: {
  tenantId?: string | null;
  userId?: string | null;
  role?: string | null;
}): ActiveSessionContext {
  const cleanTenant =
    params?.tenantId && params.tenantId.trim().length > 0
      ? params.tenantId.trim()
      : "tenant-engenharia";

  const cleanUser =
    params?.userId && params.userId.trim().length > 0
      ? params.userId.trim()
      : "player-01";

  const cleanRole: TenantRole =
    params?.role && VALID_ROLES.includes(params.role as TenantRole)
      ? (params.role as TenantRole)
      : "viewer";

  return {
    tenantId: cleanTenant,
    userId: cleanUser,
    role: cleanRole,
  };
}
