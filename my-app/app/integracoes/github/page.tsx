"use client";

import { useEffect, useState, type ReactNode } from "react";
import AppNavMenu from "@/components/AppNavMenu";

interface GitHubStatusData {
  repository: {
    fullName: string;
    url: string;
    defaultBranch: string;
  };
  branches: Array<{ name: string; sha: string }>;
  commits: Array<{
    sha: string;
    shortSha: string;
    message: string;
    author: string;
    createdAt: string | null;
    url: string;
  }>;
  checks: {
    totalCount: number;
    items: Array<{
      id: number;
      name: string;
      status: string;
      conclusion: string | null;
      url: string;
      startedAt: string | null;
      completedAt: string | null;
    }>;
  } | null;
  workflows: {
    totalCount: number;
    items: Array<{
      id: number;
      name: string;
      branch: string;
      sha: string;
      status: string;
      conclusion: string | null;
      url: string;
      createdAt: string;
    }>;
  } | null;
  deployments: Array<{
    id: number;
    environment: string;
    sha: string;
    ref: string;
    createdAt: string;
    status: string | null;
    description: string | null;
    environmentUrl: string | null;
    logUrl: string | null;
    statusError: string | null;
  }> | null;
  warnings: Record<string, string>;
  fetchedAt: string;
}

interface GitHubStatusResponse {
  ok: boolean;
  data?: GitHubStatusData;
  error?: string;
}

function isGitHubStatusData(value: unknown): value is GitHubStatusData {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  return (
    typeof data.repository === "object" &&
    data.repository !== null &&
    Array.isArray(data.branches) &&
    Array.isArray(data.commits) &&
    typeof data.warnings === "object" &&
    data.warnings !== null &&
    typeof data.fetchedAt === "string"
  );
}

function isGitHubStatusResponse(value: unknown): value is GitHubStatusResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    typeof value.ok === "boolean"
  );
}

function formatDate(value: string | null): string {
  if (!value) return "Data indisponível";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data indisponível";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function statusLabel(status: string | null, conclusion?: string | null): string {
  const value = (conclusion || status || "unknown").toLowerCase();
  const labels: Record<string, string> = {
    success: "Sucesso",
    failure: "Falhou",
    error: "Erro",
    cancelled: "Cancelado",
    timed_out: "Tempo esgotado",
    in_progress: "Em andamento",
    queued: "Na fila",
    pending: "Pendente",
    requested: "Solicitado",
    waiting: "A aguardar",
    completed: "Concluído",
    neutral: "Neutro",
    skipped: "Ignorado",
    inactive: "Inativo",
    unknown: "Sem estado",
  };
  return labels[value] || value;
}

function statusClass(status: string | null, conclusion?: string | null): string {
  const value = (conclusion || status || "unknown").toLowerCase();
  if (value === "success") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  }
  if (["failure", "error", "cancelled", "timed_out"].includes(value)) {
    return "border-rose-500/30 bg-rose-500/10 text-rose-300";
  }
  if (["in_progress", "queued", "pending", "requested", "waiting"].includes(value)) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-200";
  }
  return "border-slate-700 bg-slate-800 text-slate-300";
}

function StatusBadge({
  status,
  conclusion,
}: {
  status: string | null;
  conclusion?: string | null;
}) {
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${statusClass(status, conclusion)}`}
    >
      {statusLabel(status, conclusion)}
    </span>
  );
}

function warningMessage(code: string): string {
  if (code === "github_rate_limited") {
    return "O limite público da API do GitHub foi atingido. Tenta novamente mais tarde.";
  }
  if (code === "github_api_timeout") {
    return "O GitHub demorou demasiado a responder.";
  }
  return "O GitHub não disponibilizou estes dados neste momento.";
}

async function loadGitHubStatus(): Promise<GitHubStatusData> {
  const response = await fetch("/api/integrations/github", {
    cache: "no-store",
  });
  const body: unknown = await response.json();
  if (
    !response.ok ||
    !isGitHubStatusResponse(body) ||
    !body.ok ||
    !isGitHubStatusData(body.data)
  ) {
    const error =
      isGitHubStatusResponse(body) && typeof body.error === "string"
        ? body.error
        : "Não foi possível carregar o estado do GitHub.";
    throw new Error(error);
  }
  return body.data;
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-slate-100">{title}</h2>
        <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

export default function GitHubIntegrationPage() {
  const [data, setData] = useState<GitHubStatusData | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    void loadGitHubStatus()
      .then((result) => {
        if (active) {
          setData(result);
          setErrorMessage("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar o estado do GitHub."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <AppNavMenu />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold tracking-[0.24em] text-cyan-300">
              SYNSTROM • ENGENHARIA
            </p>
            <h1 className="mt-2 text-3xl font-bold">Ponte com GitHub</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Acompanha branches, commits, verificações e deployments do
              repositório SynStrom. Esta integração é apenas de leitura.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setErrorMessage("");
              setRefreshKey((current) => current + 1);
            }}
            disabled={loading}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium hover:border-cyan-400 disabled:cursor-wait disabled:opacity-50"
          >
            {loading ? "A atualizar..." : "Atualizar"}
          </button>
        </header>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-4 text-sm text-rose-200"
          >
            {errorMessage}
          </div>
        )}

        {loading && !data ? (
          <p role="status" className="text-sm text-slate-400">
            A consultar a API pública do GitHub...
          </p>
        ) : data ? (
          <>
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <article className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-xs font-medium text-slate-400">Repositório</p>
                <a
                  href={data.repository.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block break-all text-sm font-semibold text-cyan-300 underline decoration-cyan-300/40 underline-offset-4"
                >
                  {data.repository.fullName}
                </a>
              </article>
              <article className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-xs font-medium text-slate-400">Branch padrão</p>
                <p className="mt-2 font-mono text-sm font-semibold">
                  {data.repository.defaultBranch}
                </p>
              </article>
              <article className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-xs font-medium text-slate-400">Branches visíveis</p>
                <p className="mt-2 text-2xl font-semibold">{data.branches.length}</p>
              </article>
              <article className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-xs font-medium text-slate-400">Última atualização</p>
                <p className="mt-2 text-sm font-medium">
                  {formatDate(data.fetchedAt)}
                </p>
              </article>
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <Section
                title="Commits recentes"
                subtitle="Últimos 8 commits devolvidos pelo GitHub."
              >
                {data.commits.length ? (
                  <ul className="space-y-3">
                    {data.commits.map((commit) => (
                      <li
                        key={commit.sha}
                        className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <a
                            href={commit.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-xs text-cyan-300 hover:underline"
                          >
                            {commit.shortSha}
                          </a>
                          <time className="text-xs text-slate-500">
                            {formatDate(commit.createdAt)}
                          </time>
                        </div>
                        <p className="mt-2 break-words text-sm font-medium">
                          {commit.message}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          por {commit.author}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-400">
                    O repositório ainda não tem commits visíveis.
                  </p>
                )}
              </Section>

              <Section
                title="Branches"
                subtitle="Até 10 branches devolvidos pela API do GitHub."
              >
                {data.branches.length ? (
                  <ul className="space-y-2">
                    {data.branches.map((branch) => (
                      <li
                        key={branch.name}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3"
                      >
                        <span className="break-all font-mono text-sm">
                          {branch.name}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {branch.sha.slice(0, 7)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-400">
                    Não foram encontradas branches.
                  </p>
                )}
              </Section>

              <Section
                title="Checks do commit mais recente"
                subtitle="Verificações GitHub associadas ao último commit."
              >
                {data.warnings.checks ? (
                  <p role="status" className="text-sm text-amber-200">
                    {warningMessage(data.warnings.checks)}
                  </p>
                ) : data.checks?.items.length ? (
                  <ul className="space-y-2">
                    {data.checks.items.map((check) => (
                      <li
                        key={check.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3"
                      >
                        <a
                          href={check.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sm font-medium hover:text-cyan-300"
                        >
                          {check.name}
                        </a>
                        <StatusBadge
                          status={check.status}
                          conclusion={check.conclusion}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-400">
                    Nenhum check publicado para o commit mais recente.
                  </p>
                )}
              </Section>

              <Section
                title="GitHub Actions"
                subtitle="Últimas execuções de workflows do repositório."
              >
                {data.warnings.workflows ? (
                  <p role="status" className="text-sm text-amber-200">
                    {warningMessage(data.warnings.workflows)}
                  </p>
                ) : data.workflows?.items.length ? (
                  <ul className="space-y-2">
                    {data.workflows.items.map((run) => (
                      <li
                        key={run.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <a
                            href={run.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate text-sm font-medium hover:text-cyan-300"
                          >
                            {run.name}
                          </a>
                          <p className="mt-1 text-xs text-slate-500">
                            {run.branch} · {run.sha} · {formatDate(run.createdAt)}
                          </p>
                        </div>
                        <StatusBadge
                          status={run.status}
                          conclusion={run.conclusion}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-400">
                    Ainda não há execuções de GitHub Actions neste repositório.
                  </p>
                )}
              </Section>

              <Section
                title="Deployments"
                subtitle="Deployments registados no GitHub e o seu estado mais recente."
              >
                {data.warnings.deployments ? (
                  <p role="status" className="text-sm text-amber-200">
                    {warningMessage(data.warnings.deployments)}
                  </p>
                ) : data.deployments?.length ? (
                  <ul className="space-y-2">
                    {data.deployments.map((deployment) => (
                      <li
                        key={deployment.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold">
                              {deployment.environment}
                            </p>
                            <p className="mt-1 font-mono text-xs text-slate-500">
                              {deployment.ref} · {deployment.sha.slice(0, 7)}
                            </p>
                          </div>
                          <StatusBadge status={deployment.status} />
                        </div>
                        {deployment.description && (
                          <p className="mt-2 text-sm text-slate-400">
                            {deployment.description}
                          </p>
                        )}
                        {deployment.statusError && (
                          <p className="mt-2 text-xs text-amber-200">
                            {warningMessage(deployment.statusError)}
                          </p>
                        )}
                        <div className="mt-3 flex gap-4 text-xs">
                          {deployment.environmentUrl && (
                            <a
                              href={deployment.environmentUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-cyan-300 underline"
                            >
                              Abrir ambiente
                            </a>
                          )}
                          {deployment.logUrl && (
                            <a
                              href={deployment.logUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-cyan-300 underline"
                            >
                              Ver detalhes
                            </a>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-400">
                    Nenhum deployment foi registado via API do GitHub.
                  </p>
                )}
              </Section>
            </div>
          </>
        ) : !loading && !errorMessage ? (
          <p className="text-sm text-slate-400">
            Não há dados de integração para apresentar.
          </p>
        ) : null}
      </main>
    </div>
  );
}
