import "server-only";
import type { OAuthProviderId } from "@/modules/auth/domain/oauth-account-link.domain";

export interface ServerOAuthProviderConfig {
  provider: OAuthProviderId;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  redirectUri: string;
  configured: boolean;
}

export function getServerOAuthConfig(provider: OAuthProviderId): ServerOAuthProviderConfig {
  const defaultRedirect =
    process.env.SYNSTROM_OAUTH_BASE_REDIRECT ||
    "http://localhost:3000/api/auth/oauth-links/callback";

  switch (provider) {
    case "microsoft_entra_id": {
      const clientId = process.env.OAUTH_ENTRA_CLIENT_ID ?? "";
      const clientSecret = process.env.OAUTH_ENTRA_CLIENT_SECRET ?? "";
      const entraTenant = process.env.OAUTH_ENTRA_TENANT_COMMON || "common";
      return {
        provider,
        clientId,
        clientSecret,
        authorizeUrl: `https://login.microsoftonline.com/${entraTenant}/oauth2/v2.0/authorize`,
        tokenUrl: `https://login.microsoftonline.com/${entraTenant}/oauth2/v2.0/token`,
        redirectUri: `${defaultRedirect}?provider=microsoft_entra_id`,
        configured: Boolean(clientId && clientSecret),
      };
    }
    case "google_chrome": {
      const clientId = process.env.OAUTH_GOOGLE_CLIENT_ID ?? "";
      const clientSecret = process.env.OAUTH_GOOGLE_CLIENT_SECRET ?? "";
      return {
        provider,
        clientId,
        clientSecret,
        authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
        tokenUrl: "https://oauth2.googleapis.com/token",
        redirectUri: `${defaultRedirect}?provider=google_chrome`,
        configured: Boolean(clientId && clientSecret),
      };
    }
    case "outlook": {
      const clientId = process.env.OAUTH_OUTLOOK_CLIENT_ID ?? "";
      const clientSecret = process.env.OAUTH_OUTLOOK_CLIENT_SECRET ?? "";
      return {
        provider,
        clientId,
        clientSecret,
        authorizeUrl: "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize",
        tokenUrl: "https://login.microsoftonline.com/consumers/oauth2/v2.0/token",
        redirectUri: `${defaultRedirect}?provider=outlook`,
        configured: Boolean(clientId && clientSecret),
      };
    }
    case "xbox": {
      const clientId = process.env.OAUTH_XBOX_CLIENT_ID ?? "";
      const clientSecret = process.env.OAUTH_XBOX_CLIENT_SECRET ?? "";
      return {
        provider,
        clientId,
        clientSecret,
        authorizeUrl: "https://login.live.com/oauth20_authorize.srf",
        tokenUrl: "https://login.live.com/oauth20_token.srf",
        redirectUri: `${defaultRedirect}?provider=xbox`,
        configured: Boolean(clientId && clientSecret),
      };
    }
    case "playstation": {
      const clientId = process.env.OAUTH_PSN_CLIENT_ID ?? "";
      const clientSecret = process.env.OAUTH_PSN_CLIENT_SECRET ?? "";
      return {
        provider,
        clientId,
        clientSecret,
        authorizeUrl: "https://ca.account.sony.com/api/authz/v3/oauth/authorize",
        tokenUrl: "https://ca.account.sony.com/api/authz/v3/oauth/token",
        redirectUri: `${defaultRedirect}?provider=playstation`,
        configured: Boolean(clientId && clientSecret),
      };
    }
  }
}

export function getPublicOAuthStatus(provider: OAuthProviderId) {
  const cfg = getServerOAuthConfig(provider);
  return {
    provider: cfg.provider,
    configured: cfg.configured,
    redirectUri: cfg.redirectUri,
  };
}
