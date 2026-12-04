"use client";

import { useCallback, useEffect, useState } from "react";

interface BusinessMetricsPayload {
  status: "pre_revenue" | "early" | "operating";
  generatedAt: string;
  cac: {
    totalAcquisitionCostBRL: number;
    newCustomersInWindow: number;
    cacBRL: number | null;
    windowDays: number;
    byChannel: Array<{ channel: string; costBRL: number; wonLeads: number }>;
  };
  ltv: {
    activeSubscriptions: number;
    averageMrrBRL: number;
    averageMonthlyChurnPct: number | null;
    ltvBRL: number | null;
    arpuByTier: Array<{ planTier: string; subs: number; avgAmountBRL: number }>;
    additionalRevenuePlatformBRL: number;
  };
  churn: {
    activeSubscriptions: number;
    canceledLast30Days: number;
    churnRate30dPct: number | null;
    canceledLast90Days: number;
    churnRate90dPct: number | null;
    downgradesPastDueLast30Days: number;
  };
  pipeline: {
    totalLeads: number;
    wonLeads: number;
    lostLeads: number;
    conversionRatePct: number | null;
    stages: Array<{ status: string; count: number }>;
  };
}

const brl = (v: number): string =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const pct = (v: number | null): string => (v === null ? "—" : `${v.toFixed(2)}%`);

const CHANNEL_LABELS: Record<string, string> = {
  inbound_content: "Conteúdo inbound",
  outbound_sales: "Vendas outbound",
  paid_ads: "Anúncios pagos",
  event_conference: "Eventos/congressos",
  referral: "Indicação",
};

const FUNNEL_STAGES: Record<string, { label: string; color: string }> = {
  new: { label: "Novos", color: "bg-sky-400" },
  contacted: { label: "Contatados", color: "bg-cyan-400" },
  qualified: { label: "Qualificados", color: "bg-violet-400" },
  trialing: { label: "Em avaliação", color: "bg-amber-400" },
  won: { label: "Convertidos", color: "bg-emerald-400" },
  lost: { label: "Perdidos", color: "bg-rose-400" },
};

const STATUS_LABELS: Record<BusinessMetricsPayload["status"], { label: string; className: string }> = {
  pre_revenue: { label: "Pré-receita", className: "text-amber-300 border-amber-400/40 bg-amber-400/10" },
  early: { label: "Fase inicial", className: "text-cyan-300 border-cyan-400/40 bg-cyan-400/10" },
  operating: { label: "Operando", className: "text-emerald-300 border-emerald-400/40 bg-emerald-400/10" },
};

const CHANNEL_BAR_COLORS = [
  "bg-cyan-500",
  "bg-emerald-500",
  "bg-violet-500",
  "bg-amber-500",
  "bg-rose-500",
];

function MetricCard({
  title,
  hint,
  value,
  detail,
}: {
  title: string;
  hint: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:p-5">
      <p className="text-[11px] uppercase tracking-wider text-slate-500 sm:text-xs">{title}</p>
      <p className="mt-2 text-2xl font-bold text-slate-100 sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs text-slate-400 sm:text-sm">{hint}</p>
      <p className="mt-2 text-[11px] leading-snug text-slate-500 sm:text-xs">{detail}</p>
    </div>
  );
}

export default function BusinessMetricsPanel() {
  const [metrics, setMetrics] = useState<BusinessMetricsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [windowDays, setWindowDays] = useState(90);

  const load = useCallback(async (days: number) => {
    // setState só é chamado de forma assíncrona (após o fetch), nunca
    // sincronamente dentro do corpo do efeito.
    await Promise.resolve();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/business/metrics?windowDays=${days}`, {
        headers: { "Cache-Control": "no-store" },
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: BusinessMetricsPayload;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error ?? "Falha ao carregar métricas.");
        return;
      }
      setMetrics(json.data);
    } catch {
      setError("Falha de rede ao carregar métricas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      // setState só acontece após o await (callback assíncrono), não
      // sincronamente no corpo do efeito — evita render em cascata.
      await Promise.resolve();
      if (cancelled) return;
      await load(windowDays);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [load, windowDays]);

  // Atualização em tempo real (polling) — revalida a cada 60s; oculto quando a
  // aba está em background para poupar rede e manter "ao vivo" só quando visível.
  useEffect(() => {
    let cancelled = false;
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (cancelled) return;
      void load(windowDays);
    }, 60_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [load, windowDays]);

  const statusBadge = metrics ? STATUS_LABELS[metrics.status] : null;

  // Saúde financeira da consultoria: MRR total + relação LTV/CAC (meta B2B ≥ 3)
  const mrrTotal = metrics
    ? metrics.ltv.averageMrrBRL * metrics.ltv.activeSubscriptions
    : 0;
  const ltvCacRatio =
    metrics && metrics.ltv.ltvBRL !== null && metrics.cac.cacBRL !== null && metrics.cac.cacBRL > 0
      ? metrics.ltv.ltvBRL / metrics.cac.cacBRL
      : null;
  const healthLabel =
    mrrTotal <= 0
      ? { text: "Sem receita recorrente", cls: "text-amber-300" }
      : ltvCacRatio === null
        ? { text: "MRR ativo, aguardando CAC/LTV", cls: "text-cyan-300" }
        : ltvCacRatio >= 3
          ? { text: "Economia saudável (LTV/CAC ≥ 3)", cls: "text-emerald-300" }
          : { text: "Atenção: LTV/CAC < 3", cls: "text-amber-300" };

  const funnelMax = Math.max(metrics?.pipeline.totalLeads ?? 0, 1);
  const funnelStages = metrics
    ? metrics.pipeline.stages.map((stage) => ({
        ...FUNNEL_STAGES[stage.status],
        status: stage.status,
        count: stage.count,
      }))
    : [];
  const maxChannelCost = metrics
    ? Math.max(...metrics.cac.byChannel.map((c) => c.costBRL), 1)
    : 1;

  return (
    <section
      className="w-full space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-2xl sm:p-6"
      aria-labelledby="business-metrics-title"
    >
      <header className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="business-metrics-title" className="text-lg font-bold text-slate-100 sm:text-xl">
            Métricas do Negócio
          </h2>
          <p className="text-xs text-slate-400 sm:text-sm">
            CAC • LTV • Churn — calculados ao vivo do banco, conforme a realidade.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {statusBadge && (
            <span
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold sm:text-xs ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
          )}
          <select
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            className="min-h-[36px] rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-200"
            aria-label="Janela de aquisição"
          >
            <option value={30}>30 dias</option>
            <option value={90}>90 dias</option>
            <option value={180}>180 dias</option>
            <option value={365}>365 dias</option>
          </select>
          <button
            type="button"
            onClick={() => void load(windowDays)}
            disabled={loading}
            className="min-h-[36px] rounded-md border border-slate-700 bg-slate-800 px-3 py-1 text-sm text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? "..." : "Atualizar"}
          </button>
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {!metrics && !error && <p className="text-sm text-slate-400">Carregando métricas…</p>}

      {metrics && (
        <>
          {/* Cards de saúde financeira: 1 coluna no celular, 2 no tablet, 3 no desktop */}
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
            <MetricCard
              title="CAC"
              hint="Custo de aquisição por cliente ganho"
              value={metrics.cac.cacBRL !== null ? brl(metrics.cac.cacBRL) : "—"}
              detail={`${brl(metrics.cac.totalAcquisitionCostBRL)} investidos • ${metrics.cac.newCustomersInWindow} clientes em ${metrics.cac.windowDays} dias`}
            />
            <MetricCard
              title="LTV"
              hint="MRR médio ÷ churn mensal"
              value={metrics.ltv.ltvBRL !== null ? brl(metrics.ltv.ltvBRL) : "—"}
              detail={`${metrics.ltv.activeSubscriptions} assinaturas ativas • MRR médio ${brl(metrics.ltv.averageMrrBRL)}`}
            />
            <MetricCard
              title="Churn mensal"
              hint="Canceladas nos últimos 30 dias"
              value={pct(metrics.churn.churnRate30dPct)}
              detail={`${metrics.churn.canceledLast30Days} canceladas • ${metrics.churn.downgradesPastDueLast30Days} inadimplentes (past due)`}
            />
          </div>

          {/* Distribuição do pipeline por etapa atual; a base não registra histórico de transições. */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xs uppercase tracking-wider text-slate-400">
                  Funil de clientes
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Leads captados nos últimos {metrics.cac.windowDays} dias • etapa atual
                </p>
              </div>
              <p className="text-sm font-semibold text-slate-200">
                Conversão final:{" "}
                <span className="text-emerald-300">{pct(metrics.pipeline.conversionRatePct)}</span>
              </p>
            </div>
            {/* Saúde financeira da consultoria em tempo real */}
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-slate-800 pt-3 text-sm">
              <span className="text-slate-400">
                MRR total: <span className="font-mono font-semibold text-slate-100">{brl(mrrTotal)}</span>
              </span>
              <span className={healthLabel.cls}>{healthLabel.text}</span>
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {funnelStages.map((stage) => (
                <li
                  key={stage.status}
                  className="rounded-lg border border-slate-800 bg-slate-900/70 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs text-slate-300">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${stage.color}`} />
                      {stage.label}
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-100">
                      {stage.count}
                    </span>
                  </div>
                  <div
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={funnelMax}
                    aria-valuenow={stage.count}
                    aria-label={`${stage.label}: ${stage.count} de ${metrics.pipeline.totalLeads} leads`}
                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ${stage.color}`}
                      style={{
                        width: `${Math.min(100, (stage.count / funnelMax) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="mt-1 text-right text-[11px] text-slate-500">
                    {metrics.pipeline.totalLeads > 0
                      ? `${((stage.count / metrics.pipeline.totalLeads) * 100).toFixed(1)}%`
                      : "0%"}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          {/* Pipeline + ARPU: empilhados no celular, lado a lado no desktop */}
          <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4 lg:grid-cols-2">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wider text-slate-500">Pipeline de leads</p>
              <p className="mt-1 text-base font-semibold text-slate-100 sm:text-lg">
                {metrics.pipeline.totalLeads} leads •{" "}
                <span className="text-emerald-300">{metrics.pipeline.wonLeads} ganhos</span> •{" "}
                <span className="text-red-300">{metrics.pipeline.lostLeads} perdidos</span>
              </p>
              <p className="mt-1 text-sm text-slate-400">
                Conversão: {pct(metrics.pipeline.conversionRatePct)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wider text-slate-500">ARPU por tier (B2B)</p>
              {metrics.ltv.arpuByTier.length === 0 ? (
                <p className="mt-1 text-sm text-slate-400">Nenhuma assinatura registrada ainda.</p>
              ) : (
                <ul className="mt-1 space-y-1 text-sm text-slate-300">
                  {metrics.ltv.arpuByTier.map((t) => (
                    <li
                      key={t.planTier}
                      className="flex flex-wrap justify-between gap-x-4 gap-y-0.5"
                    >
                      <span className="capitalize">{t.planTier}</span>
                      <span className="font-mono text-xs sm:text-sm">
                        {t.subs} × {brl(t.avgAmountBRL)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {metrics.cac.byChannel.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-500">
                CAC por canal ({metrics.cac.windowDays} dias)
              </p>
              <ul className="mt-2 space-y-2">
                {metrics.cac.byChannel.map((c, i) => (
                  <li key={c.channel} className="text-sm text-slate-300">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-medium text-slate-200">
                        {CHANNEL_LABELS[c.channel] ?? c.channel}
                      </span>
                      <span className="font-mono text-xs sm:text-sm">
                        {brl(c.costBRL)} • {c.wonLeads} ganhos
                        {c.costBRL > 0 && c.wonLeads > 0 && (
                          <span className="text-slate-400"> → CAC {brl(c.costBRL / c.wonLeads)}</span>
                        )}
                      </span>
                    </div>
                    <div
                      role="meter"
                      aria-valuemin={0}
                      aria-valuemax={maxChannelCost}
                      aria-valuenow={c.costBRL}
                      aria-label={`Gasto em ${CHANNEL_LABELS[c.channel] ?? c.channel}: ${brl(c.costBRL)}`}
                      className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          CHANNEL_BAR_COLORS[i % CHANNEL_BAR_COLORS.length]
                        }`}
                        style={{ width: `${Math.min(100, (c.costBRL / maxChannelCost) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {metrics.status === "pre_revenue" && (
            <p className="rounded-lg border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-amber-200">
              O negócio está em <strong>pré-receita</strong>: as métricas ficam vazias até a
              primeira assinatura. O caminho é registrar leads em{" "}
              <code className="break-all rounded bg-slate-800 px-1">acquisition_leads</code>, custos
              em{" "}
              <code className="break-all rounded bg-slate-800 px-1">acquisition_costs</code> e
              acompanhar a conversão do pipeline — essa é a métrica que importa agora.
            </p>
          )}

          <p className="text-[11px] text-slate-600 sm:text-xs">
            Gerado em {new Date(metrics.generatedAt).toLocaleString("pt-BR")} • fonte: banco de
            produção, sem estimativas • atualiza automaticamente a cada 60 s enquanto esta aba
            estiver visível. Registre novos leads no formulário abaixo para mover o funil.
          </p>
        </>
      )}
    </section>
  );
}
