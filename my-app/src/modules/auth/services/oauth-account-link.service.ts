import {
  assertRecordBelongsToTenant,
  assertTenantContext,
  assertTenantRole,
} from "@/core/tenant/tenant-guard";
import {
  SYNSTROM_OAUTH_PROVIDERS,
  type LinkExternalAccountInput,
  type LinkedExternalAccountRecord,
} from "@/modules/auth/domain/oauth-account-link.domain";
import type { TenantContext } from "@/shared/types/tenant";

export class OAuthAccountLinkService {
  public listProviderSpecs() {
    return Object.values(SYNSTROM_OAUTH_PROVIDERS);
  }

  public linkAccount(
    input: LinkExternalAccountInput,
    ctx: TenantContext
  ): LinkedExternalAccountRecord {
    const validCtx = assertTenantContext(ctx);
    assertTenantRole(validCtx, ["owner", "admin", "curator", "producer", "viewer"]);

    if (!input.providerAccountId || input.providerAccountId.trim().length < 2) {
      throw new Error("Identificador da conta OAuth (providerAccountId) é obrigatório.");
    }
    if (!input.providerHandleOrEmail || input.providerHandleOrEmail.trim().length < 3) {
      throw new Error("Handle/Gamertag/PSN ID ou e-mail da conta é obrigatório.");
    }

    const spec = SYNSTROM_OAUTH_PROVIDERS[input.provider];
    const record: LinkedExternalAccountRecord = {
      tenantId: validCtx.tenantId,
      linkId: `oauth-${input.provider}-${crypto.randomUUID().slice(0, 8)}`,
      userId: input.userId.trim() || validCtx.userId,
      audience: input.audience,
      provider: input.provider,
      providerAccountId: input.providerAccountId.trim(),
      providerHandleOrEmail: input.providerHandleOrEmail.trim(),
      scopes: input.scopes && input.scopes.length > 0 ? input.scopes : spec.recommendedScopes,
      status: "linked",
      linkedAt: new Date().toISOString(),
    };

    return assertRecordBelongsToTenant(record, validCtx);
  }
}
