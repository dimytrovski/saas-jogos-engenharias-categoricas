"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, Check, RefreshCw, Search, Settings2 } from "lucide-react";
import { fetchWithAuth } from "@/lib/firebase/fetch-with-auth";

const STORAGE_KEY = "synstrom.google-ai.selected-model";

interface GoogleAIModel {
  name: string;
  displayName: string;
  description: string;
  supportedActions: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

interface ModelsResponse {
  models: GoogleAIModel[];
  error?: string;
  details?: string;
}

function isGoogleAIModel(value: unknown): value is GoogleAIModel {
  if (!value || typeof value !== "object") return false;
  const model = value as Record<string, unknown>;
  return (
    typeof model.name === "string" &&
    typeof model.displayName === "string" &&
    typeof model.description === "string" &&
    Array.isArray(model.supportedActions) &&
    model.supportedActions.every((action) => typeof action === "string")
  );
}

function isModelsResponse(value: unknown): value is ModelsResponse {
  if (!value || typeof value !== "object") return false;
  const response = value as Record<string, unknown>;
  return (
    Array.isArray(response.models) &&
    response.models.every(isGoogleAIModel) &&
    (response.error === undefined || typeof response.error === "string") &&
    (response.details === undefined || typeof response.details === "string")
  );
}

async function fetchGoogleAIModels(): Promise<GoogleAIModel[]> {
  const response = await fetchWithAuth("/api/ai/models", { cache: "no-store" });
  const payload: unknown = await response.json();

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : `Falha ao carregar modelos (HTTP ${response.status}).`;
    const details =
      payload &&
      typeof payload === "object" &&
      "details" in payload &&
      typeof payload.details === "string"
        ? payload.details
        : "";
    throw new Error([message, details].filter(Boolean).join(" "));
  }

  if (!isModelsResponse(payload)) {
    throw new Error("A resposta da API de modelos veio em um formato inválido.");
  }

  return payload.models;
}

export default function AIModelSettings() {
  const [models, setModels] = useState<GoogleAIModel[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => {
    let active = true;

    fetchGoogleAIModels()
      .then((loadedModels) => {
        if (!active) return;
        setModels(loadedModels);
        setLastUpdated(new Date());

        try {
          const savedModel = window.localStorage.getItem(STORAGE_KEY);
          if (savedModel && loadedModels.some((model) => model.name === savedModel)) {
            setSelectedModel(savedModel);
          } else if (savedModel) {
            window.localStorage.removeItem(STORAGE_KEY);
            setSelectedModel("");
          }
        } catch {
          setError("Não foi possível acessar a preferência salva neste navegador.");
        }
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Erro desconhecido ao carregar modelos."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function refreshModels() {
    setLoading(true);
    setError("");
    fetchGoogleAIModels()
      .then((loadedModels) => {
        setModels(loadedModels);
        setLastUpdated(new Date());

        const savedModel = window.localStorage.getItem(STORAGE_KEY);
        if (savedModel && loadedModels.some((model) => model.name === savedModel)) {
          setSelectedModel(savedModel);
        } else if (savedModel) {
          window.localStorage.removeItem(STORAGE_KEY);
          setSelectedModel("");
        }
      })
      .catch((loadError: unknown) => {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Erro desconhecido ao carregar modelos."
        );
      })
      .finally(() => setLoading(false));
  }

  const filteredModels = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return models;
    return models.filter((model) =>
      [model.displayName, model.name, model.description]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query)
    );
  }, [models, search]);

  function chooseModel(modelName: string) {
    setSelectedModel(modelName);
    setError("");
    try {
      window.localStorage.setItem(STORAGE_KEY, modelName);
    } catch {
      setError(
        "O modelo foi selecionado nesta sessão, mas o navegador não permitiu salvar a preferência."
      );
    }
  }

  const selected = models.find((model) => model.name === selectedModel);

  return (
    <main className="min-h-screen bg-[#040811] px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao SynStrom
        </Link>

        <header className="mt-8 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2.5 text-cyan-200">
              <Settings2 className="h-5 w-5" />
            </span>
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-cyan-300">
                Configurações
              </p>
              <h1 className="mt-1 text-2xl font-semibold text-white sm:text-3xl">
                Modelos de IA
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
                Consulte o catálogo da sua chave do Google AI Studio e escolha o
                modelo ativo. A lista é carregada da API, sem nomes de modelos
                fixos no aplicativo.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshModels}
            disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-700 px-3 text-sm font-medium text-slate-200 transition hover:border-cyan-300/50 hover:text-white disabled:cursor-wait disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Atualizar catálogo
          </button>
        </header>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-rose-400/30 bg-rose-950/40 px-4 py-3 text-sm leading-6 text-rose-100"
          >
            {error}
            {error.startsWith("Faça login") && (
              <>
                {" "}
                <Link href="/login" className="font-semibold underline">
                  Entrar
                </Link>
              </>
            )}
          </div>
        )}

        <section className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Catálogo disponível
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {loading
                    ? "Consultando sua conta..."
                    : `${models.length} ${models.length === 1 ? "modelo encontrado" : "modelos encontrados"}`}
                  {lastUpdated &&
                    ` · atualizado às ${lastUpdated.toLocaleTimeString("pt-BR")}`}
                </p>
              </div>
              <label className="relative block w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Filtrar modelos"
                  aria-label="Filtrar modelos de IA"
                  className="h-10 w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-400/70"
                />
              </label>
            </div>

            {loading && models.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">
                Carregando modelos da sua conta...
              </p>
            ) : !loading && models.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">
                {error
                  ? "Corrija a configuração indicada acima e tente atualizar o catálogo."
                  : "A API não retornou modelos disponíveis para esta chave."}
              </p>
            ) : filteredModels.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">
                Nenhum modelo corresponde ao filtro.
              </p>
            ) : (
              <ul className="mt-4 max-h-[34rem] space-y-2 overflow-y-auto pr-1">
                {filteredModels.map((model) => {
                  const isSelected = selectedModel === model.name;
                  return (
                    <li key={model.name}>
                      <button
                        type="button"
                        onClick={() => chooseModel(model.name)}
                        aria-pressed={isSelected}
                        className={`w-full rounded-xl border p-3 text-left transition ${
                          isSelected
                            ? "border-cyan-400/60 bg-cyan-400/10"
                            : "border-slate-800 bg-slate-900/50 hover:border-slate-600"
                        }`}
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block font-medium text-white">
                              {model.displayName}
                            </span>
                            <span className="mt-1 block break-all font-mono text-xs text-slate-400">
                              {model.name}
                            </span>
                            {model.description && (
                              <span className="mt-2 block text-xs leading-5 text-slate-400">
                                {model.description}
                              </span>
                            )}
                            {model.supportedActions.length > 0 && (
                              <span className="mt-2 block text-[11px] text-slate-500">
                                Recursos: {model.supportedActions.join(", ")}
                              </span>
                            )}
                          </span>
                          {isSelected && (
                            <Check
                              className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300"
                              aria-label="Modelo selecionado"
                            />
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <aside className="h-fit rounded-2xl border border-slate-800 bg-slate-950/70 p-5">
            <div className="flex items-center gap-2 text-cyan-200">
              <Bot className="h-4 w-4" />
              <h2 className="text-sm font-semibold">Modelo ativo</h2>
            </div>
            {selected ? (
              <div className="mt-4">
                <p className="font-medium text-white">{selected.displayName}</p>
                <code className="mt-2 block break-all rounded-lg bg-slate-900 p-2 text-xs text-cyan-100">
                  {selected.name}
                </code>
                {selected.inputTokenLimit && (
                  <p className="mt-3 text-xs text-slate-400">
                    Limite de entrada: {selected.inputTokenLimit.toLocaleString("pt-BR")} tokens
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm leading-6 text-slate-400">
                Selecione um modelo no catálogo. Sua escolha fica salva neste
                navegador.
              </p>
            )}
            <p className="mt-5 border-t border-slate-800 pt-4 text-xs leading-5 text-slate-500">
              A chave permanece no servidor e não é enviada ao navegador.
              Configure <code className="text-slate-300">GEMINI_API_KEY</code>{" "}
              no <code className="text-slate-300">.env.local</code>.
            </p>
          </aside>
        </section>
      </div>
    </main>
  );
}
