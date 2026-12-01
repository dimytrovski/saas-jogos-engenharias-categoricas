import { TenantScopeError } from "@/core/tenant/tenant-guard";
import {
  SYNSTROM_OAUTH_PROVIDERS,
  type LinkExternalAccountInput,
  type LinkedExternalAccountRecord,
} from "@/modules/auth/domain/oauth-account-link.domain";
import { OAuthAccountLinkService } from "@/modules/auth/services/oauth-account-link.service";
import type { TenantContext, TenantRole } from "@/shared/types/tenant";

const linkService = new OAuthAccountLinkService();
const linkedAccountsByTenant = new Map<string, LinkedExternalAccountRecord[]>();

function extractCtx(headers: Headers): TenantContext {
  return {
    tenantId: headers.get("x-tenant-id") ?? "",
    userId: headers.get("x-user-id") ?? "",
    requestId: headers.get("x-request-id") ?? crypto.randomUUID(),
    role: (headers.get("x-tenant-role") as TenantRole | null) ?? "viewer",
  };
}

export function handleListOAuthProviders(headers: Headers) {
  const ctx = extractCtx(headers);
  if (!ctx.tenantId) {
    throw new TenantScopeError("Cabeçalho x-tenant-id é obrigatório.", 400);
  }
  const items = linkedAccountsByTenant.get(ctx.tenantId) ?? [];
  return {
    tenantId: ctx.tenantId,
    providers: linkService.listProviderSpecs(),
    linkedAccounts: items,
  };
}

export function handleLinkOAuthAccount(headers: Headers, payload: LinkExternalAccountInput) {
  const ctx = extractCtx(headers);
  if (!payload?.provider || !(payload.provider in SYNSTROM_OAUTH_PROVIDERS)) {
    throw new Error(
      "Provedor OAuth inválido. Use: microsoft_entra_id, google_chrome, outlook, xbox ou playstation."
    );
  }

  const created = linkService.linkAccount(payload, ctx);
  const current = linkedAccountsByTenant.get(created.tenantId) ?? [];
  const filtered = current.filter(
    (acc) => !(acc.provider === created.provider && acc.userId === created.userId)
  );
  linkedAccountsByTenant.set(created.tenantId, [created, ...filtered]);
  return created;
}

export function mapAuthError(error: unknown): { status: number; message: string } {
  if (error instanceof TenantScopeError) {
    return { status: error.statusCode, message: error.message };
  }
  if (error instanceof Error) {
    return { status: 400, message: error.message };
  }
  return { status: 500, message: "Erro interno ao vincular conta OAuth." };
}
