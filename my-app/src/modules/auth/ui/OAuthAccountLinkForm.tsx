"use client";

import React, { useState } from "react";
import {
  SYNSTROM_OAUTH_PROVIDERS,
  type OAuthProviderId,
  type ParticipantAudience,
} from "@/modules/auth/domain/oauth-account-link.domain";

interface OAuthAccountLinkFormProps {
  defaultTenantId?: string;
  defaultUserId?: string;
  defaultRole?: "owner" | "admin" | "curator" | "producer" | "viewer";
  onLinked?: (payload: unknown) => void;
}

const PROVIDER_LIST = Object.values(SYNSTROM_OAUTH_PROVIDERS);

export default function OAuthAccountLinkForm({
  defaultTenantId = "tenant-engenharia",
  defaultUserId = "player-01",
  defaultRole = "viewer",
  onLinked,
}: OAuthAccountLinkFormProps) {
  const [tenantId, setTenantId] = useState(defaultTenantId);
  const [userId, setUserId] = useState(defaultUserId);
  const [role, setRole] = useState(defaultRole);
  const [audience, setAudience] = useState<ParticipantAudience>("player");
  const [provider, setProvider] = useState<OAuthProviderId>("google_chrome");

  const [mode, setMode] = useState<"direct" | "callback">("direct");
  const [providerAccountId, setProviderAccountId] = useState("");
  const [providerHandleOrEmail, setProviderHandleOrEmail] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [codeVerifier, setCodeVerifier] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  const selectedSpec = SYNSTROM_OAUTH_PROVIDERS[provider];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId.trim(),
        "x-user-id": userId.trim(),
        "x-tenant-role": role,
      };

      const endpoint =
        mode === "callback" ? "/api/auth/oauth-links/callback" : "/api/auth/oauth-links";

      const body =
        mode === "callback"
          ? {
              provider,
              audience,
              code: authCode.trim(),
              codeVerifier: codeVerifier.trim() || undefined,
            }
          : {
              userId: userId.trim(),
              audience,
              provider,
              providerAccountId: providerAccountId.trim(),
              providerHandleOrEmail: providerHandleOrEmail.trim(),
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });

      const json = (await res.json()) as { ok?: boolean; error?: string; data?: unknown };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `Falha HTTP ${res.status} ao vincular conta.`);
      }

      setFeedback({
        type: "success",
        message: `Conta ${selectedSpec.displayName} vinculada para ${
          audience === "player" ? "Jogador" : "Telespectador"
        } no tenant "${tenantId}".`,
      });
      onLinked?.(json.data);
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Erro inesperado ao vincular conta.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="w-full max-w-2xl mx-auto rounded-2xl border border-slate-800 bg-slate-950/90 p-6 text-slate-100 shadow-xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
            SynStrom • Identidade &amp; Comunicação OAuth
          </p>
          <h2 className="text-lg font-bold text-white">
            Vincular Conta de Jogador ou Telespectador
          </h2>
        </div>

        <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("direct")}
            className={`rounded-md px-3 py-1 transition ${
              mode === "direct"
                ? "bg-cyan-500/20 font-semibold text-cyan-300"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Cadastro Interno
          </button>
          <button
            type="button"
            onClick={() => setMode("callback")}
            className={`rounded-md px-3 py-1 transition ${
              mode === "callback"
                ? "bg-amber-500/20 font-semibold text-amber-300"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Troca de Code (Server)
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Tenant ID</label>
            <input
              type="text"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">User ID</label>
            <input
              type="text"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Papel no Tenant</label>
            <select
              value={role}
              onChange={(e) =>
                setRole(e.target.value as "owner" | "admin" | "curator" | "producer" | "viewer")
              }
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            >
              <option value="viewer">viewer</option>
              <option value="producer">producer</option>
              <option value="curator">curator</option>
              <option value="admin">admin</option>
              <option value="owner">owner</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Perfil do Participante</label>
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as ParticipantAudience)}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            >
              <option value="player">Jogador (Player)</option>
              <option value="spectator">Telespectador (Spectator)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Provedor OAuth</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as OAuthProviderId)}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
            >
              {PROVIDER_LIST.map((item) => (
                <option key={item.provider} value={item.provider}>
                  {item.displayName} ({item.authProtocol})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3 text-xs text-slate-300">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <span className="font-semibold text-white">{selectedSpec.displayName}</span>
            <span className="text-slate-400">
              Scopes: {selectedSpec.recommendedScopes.join(", ")}
            </span>
          </div>
          <p className="text-slate-400">{selectedSpec.audienceRelevance[audience]}</p>
        </div>

        {mode === "direct" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                ID da Conta no Provedor (ex.: xbl-..., psn-..., sub/oid)
              </label>
              <input
                type="text"
                value={providerAccountId}
                onChange={(e) => setProviderAccountId(e.target.value)}
                placeholder="ex.: xbl-994821"
                required
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Gamertag / PSN ID / E-mail
              </label>
              <input
                type="text"
                value={providerHandleOrEmail}
                onChange={(e) => setProviderHandleOrEmail(e.target.value)}
                placeholder="ex.: EngPlayerBR ou nome@dominio.com"
                required
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Authorization Code (trocado no servidor)
              </label>
              <input
                type="text"
                value={authCode}
                onChange={(e) => setAuthCode(e.target.value)}
                placeholder="Cole o authorization code recebido"
                required
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                PKCE code_verifier (opcional)
              </label>
              <input
                type="text"
                value={codeVerifier}
                onChange={(e) => setCodeVerifier(e.target.value)}
                placeholder="Opcional para fluxo PKCE"
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
              />
            </div>
          </div>
        )}

        {feedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              feedback.type === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/40 bg-rose-500/10 text-rose-200"
            }`}
          >
            {feedback.message}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting
            ? "A processar vínculo..."
            : mode === "callback"
            ? "Validar Code no Servidor e Vincular"
            : "Salvar Vinculação OAuth no Tenant"}
        </button>
      </form>
    </section>
  );
}
