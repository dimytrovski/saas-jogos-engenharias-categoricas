import type { TenantScopedRecord } from "@/shared/types/tenant";

export type OAuthProviderId =
  | "microsoft_entra_id"
  | "google_chrome"
  | "outlook"
  | "xbox"
  | "playstation";

export type ParticipantAudience = "player" | "spectator";

export interface OAuthProviderSpec {
  provider: OAuthProviderId;
  displayName: string;
  authProtocol: "OIDC / OAuth 2.0" | "OAuth 2.0";
  recommendedScopes: string[];
  audienceRelevance: Record<ParticipantAudience, string>;
}

export const SYNSTROM_OAUTH_PROVIDERS: Record<OAuthProviderId, OAuthProviderSpec> = {
  microsoft_entra_id: {
    provider: "microsoft_entra_id",
    displayName: "Microsoft Entra ID",
    authProtocol: "OIDC / OAuth 2.0",
    recommendedScopes: ["openid", "profile", "email"],
    audienceRelevance: {
      player: "Identidade institucional/equipe para torneios e salas de engenharia.",
      spectator: "Acesso autenticado de parceiros e organizações vinculadas.",
    },
  },
  google_chrome: {
    provider: "google_chrome",
    displayName: "Google Chrome",
    authProtocol: "OIDC / OAuth 2.0",
    recommendedScopes: ["openid", "profile", "email"],
    audienceRelevance: {
      player: "Login rápido e sincronização de sessão web para jogadores.",
      spectator: "Acesso imediato de telespectadores com sincronia de perfil/preferências.",
    },
  },
  outlook: {
    provider: "outlook",
    displayName: "Outlook",
    authProtocol: "OIDC / OAuth 2.0",
    recommendedScopes: ["openid", "profile", "email", "User.Read"],
    audienceRelevance: {
      player: "Confirmação de e-mail e notificações de partidas/chaveamentos.",
      spectator: "Alertas de transmissões ao vivo, convites e recibos de licença.",
    },
  },
  xbox: {
    provider: "xbox",
    displayName: "Xbox",
    authProtocol: "OAuth 2.0",
    recommendedScopes: ["Xboxlive.signin", "Xboxlive.offline_access"],
    audienceRelevance: {
      player: "Vinculação de gamertag/identidade de console para partidas e telemetria.",
      spectator: "Acompanhamento de criadores e eventos integrados ao ecossistema Xbox.",
    },
  },
  playstation: {
    provider: "playstation",
    displayName: "PlayStation",
    authProtocol: "OAuth 2.0",
    recommendedScopes: ["psn:s2s", "openid", "profile"],
    audienceRelevance: {
      player: "Vinculação de PSN ID para competições e registro de sessões.",
      spectator: "Engajamento de audiência e notificações de transmissões multiplataforma.",
    },
  },
};

export interface LinkedExternalAccountRecord extends TenantScopedRecord {
  linkId: string;
  userId: string;
  audience: ParticipantAudience;
  provider: OAuthProviderId;
  providerAccountId: string;
  providerHandleOrEmail: string;
  scopes: string[];
  status: "linked" | "pending_verification" | "revoked";
  linkedAt: string;
}

export interface LinkExternalAccountInput {
  userId: string;
  audience: ParticipantAudience;
  provider: OAuthProviderId;
  providerAccountId: string;
  providerHandleOrEmail: string;
  scopes?: string[];
}
