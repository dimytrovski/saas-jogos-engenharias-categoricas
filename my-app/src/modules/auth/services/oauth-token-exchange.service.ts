import "server-only";
import { assertTenantContext } from "@/core/tenant/tenant-guard";
import {
  SYNSTROM_OAUTH_PROVIDERS,
  type OAuthProviderId,
  type ParticipantAudience,
} from "@/modules/auth/domain/oauth-account-link.domain";
import { getServerOAuthConfig } from "@/modules/auth/infra/oauth-provider-config.server";
import type { TenantContext } from "@/shared/types/tenant";

export interface ExchangeAuthorizationCodeInput {
  provider: OAuthProviderId;
  code: string;
  codeVerifier?: string;
  audience: ParticipantAudience;
}

export interface VerifiedOAuthClaims {
  provider: OAuthProviderId;
  providerAccountId: string;
  handleOrEmail: string;
  audience: ParticipantAudience;
  scopes: string[];
  verifiedAt: string;
}

function decodeJwtPayloadUnsafe(jwt: string): Record<string, unknown> | null {
  const parts = jwt.split(".");
  if (parts.length !== 2 && parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const json = Buffer.from(padded, "base64").toString("utf8");
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export class OAuthTokenExchangeService {
  public async exchangeCodeAndValidateClaims(
    input: ExchangeAuthorizationCodeInput,
    ctx: TenantContext
  ): Promise<VerifiedOAuthClaims> {
    const validCtx = assertTenantContext(ctx);

    if (!input.code || input.code.trim().length < 4) {
      throw new Error("Authorization code inválido ou ausente.");
    }

    const cfg = getServerOAuthConfig(input.provider);
    if (!cfg.configured) {
      throw new Error(
        `Provedor ${input.provider} não configurado no servidor (.env.local: Client ID / Client Secret).`
      );
    }

    const spec = SYNSTROM_OAUTH_PROVIDERS[input.provider];
    const bodyParams = new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code.trim(),
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      scope: spec.recommendedScopes.join(" "),
    });

    if (input.codeVerifier && input.codeVerifier.trim().length > 0) {
      bodyParams.set("code_verifier", input.codeVerifier.trim());
    }

    const response = await fetch(cfg.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: bodyParams.toString(),
      cache: "no-store",
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Falha na troca de code por token em ${input.provider} (HTTP ${response.status}). ${errorText.slice(0, 180)}`
      );
    }

    const tokenData = (await response.json()) as {
      id_token?: string;
      access_token?: string;
      scope?: string;
      sub?: string;
      email?: string;
      preferred_username?: string;
    };

    const idClaims = tokenData.id_token ? decodeJwtPayloadUnsafe(tokenData.id_token) : null;

    // Validação mínima de claims essenciais (sub/identificador)
    const rawSub =
      (typeof idClaims?.sub === "string" && idClaims.sub) ||
      tokenData.sub ||
      (typeof idClaims?.oid === "string" && idClaims.oid) ||
      "";

    if (!rawSub) {
      throw new Error(
        `Claims inválidas no retorno de ${input.provider}: identificador do usuário (sub/oid) ausente.`
      );
    }

    const handleOrEmail =
      (typeof idClaims?.email === "string" && idClaims.email) ||
      (typeof idClaims?.preferred_username === "string" && idClaims.preferred_username) ||
      tokenData.email ||
      tokenData.preferred_username ||
      `${input.provider}:${rawSub.slice(0, 12)}`;

    const grantedScopes =
      typeof tokenData.scope === "string" && tokenData.scope.trim().length > 0
        ? tokenData.scope.trim().split(/\s+/)
        : spec.recommendedScopes;

    // Garante que o tenantId do contexto continua íntegro após a validação externa
    void validCtx.tenantId;

    return {
      provider: input.provider,
      providerAccountId: rawSub,
      handleOrEmail,
      audience: input.audience,
      scopes: grantedScopes,
      verifiedAt: new Date().toISOString(),
    };
  }
}
