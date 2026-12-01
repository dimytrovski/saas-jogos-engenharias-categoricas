import { NextResponse } from "next/server";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";
import { mapAuthError } from "@/modules/auth/api/oauth-link.handler";
import {
  SYNSTROM_OAUTH_PROVIDERS,
  type OAuthProviderId,
  type ParticipantAudience,
} from "@/modules/auth/domain/oauth-account-link.domain";
import { OAuthAccountLinkService } from "@/modules/auth/services/oauth-account-link.service";
import { OAuthTokenExchangeService } from "@/modules/auth/services/oauth-token-exchange.service";
import type { TenantContext, TenantSessionUser } from "@/shared/types/tenant";

/**
 * The tenant/user identity MUST come from the server-side authenticated session
 * (Firebase ID token or signed session cookie), never from client-supplied
 * headers such as x-tenant-id / x-user-id, which an attacker can forge freely.
 */
async function resolveServerTenantContext(): Promise<TenantContext | null> {
  const user = await getCurrentAuthenticatedUser();
  if (!user) return null;
  const sessionUser = user as TenantSessionUser;
  return {
    tenantId: sessionUser.tenantId ?? sessionUser.id,
    userId: sessionUser.id,
    requestId: crypto.randomUUID(),
    role: (sessionUser.role as TenantContext["role"]) ?? "viewer",
  };
}

const exchangeService = new OAuthTokenExchangeService();
const linkService = new OAuthAccountLinkService();

export async function POST(request: Request) {
  try {
    const ctx = await resolveServerTenantContext();
    if (!ctx) {
      return NextResponse.json(
        { ok: false, error: "Autenticação necessária." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      provider?: OAuthProviderId;
      code?: string;
      codeVerifier?: string;
      audience?: ParticipantAudience;
    };

    if (!body?.provider || !(body.provider in SYNSTROM_OAUTH_PROVIDERS)) {
      return NextResponse.json(
        { ok: false, error: "Provedor OAuth inválido." },
        { status: 400 }
      );
    }

    const audience: ParticipantAudience =
      body.audience === "spectator" ? "spectator" : "player";

    const verified = await exchangeService.exchangeCodeAndValidateClaims(
      {
        provider: body.provider,
        code: body.code ?? "",
        codeVerifier: body.codeVerifier,
        audience,
      },
      ctx
    );

    const linked = linkService.linkAccount(
      {
        userId: ctx.userId,
        audience: verified.audience,
        provider: verified.provider,
        providerAccountId: verified.providerAccountId,
        providerHandleOrEmail: verified.handleOrEmail,
        scopes: verified.scopes,
      },
      ctx
    );

    return NextResponse.json(
      {
        ok: true,
        data: {
          linkedAccount: linked,
          verifiedAt: verified.verifiedAt,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const mapped = mapAuthError(error);
    return NextResponse.json({ ok: false, error: mapped.message }, { status: mapped.status });
  }
}
