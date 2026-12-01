export type TenantRole = "owner" | "admin" | "curator" | "producer" | "viewer";

export interface TenantContext {
  tenantId: string;
  userId: string;
  requestId: string;
  role: TenantRole;
}

export interface TenantSessionUser {
  id: string;
  tenantId?: string | null;
  role?: TenantRole | null;
}

export interface TenantScopedRecord {
  tenantId: string;
}
