"use client";

import { useCallback, useEffect, useState } from "react";

const SEGMENTS = [
  { value: "engenharia_geral", label: "Engenharia geral" },
  { value: "energia_solar", label: "Energia solar" },
  { value: "hidrica_saneamento", label: "Hídrica / saneamento" },
  { value: "estrutural_construcao", label: "Estrutural / construção" },
  { value: "ambiental_esg", label: "Ambiental / ESG" },
  { value: "petroleo_gas", label: "Petróleo & gás" },
  { value: "mineração", label: "Mineração" },
  { value: "outro", label: "Outro" },
] as const;

const CHANNELS = [
  { value: "inbound_content", label: "Conteúdo inbound" },
  { value: "outbound_sales", label: "Vendas outbound" },
  { value: "paid_ads", label: "Anúncios pagos" },
  { value: "event_conference", label: "Evento / congresso" },
  { value: "referral", label: "Indicação" },
] as const;

const PROJECT_TYPES = [
  { value: "consultoria_especializada", label: "Consultoria especializada" },
  { value: "projeto_executivo", label: "Projeto executivo" },
  { value: "diagnostico_tecnico", label: "Diagnóstico técnico" },
  { value: "software_energometria", label: "Software / energometria" },
  { value: "outro", label: "Outro" },
] as const;

interface LeadRecord {
  id: number;
  companyName: string;
  segment: string;
  status: string;
  contactName: string | null;
  contactEmail: string | null;
  projectType: string | null;
  firstTouchAt: string;
}

interface FormState {
  companyName: string;
  contactName: string;
  contactEmail: string;
  segment: string;
  channel: string;
  projectType: string;
  projectNeed: string;
  estimatedBudgetBRL: string;
  estimatedMrrBRL: string;
}

const EMPTY_FORM: FormState = {
  companyName: "",
  contactName: "",
  contactEmail: "",
  segment: "engenharia_geral",
  channel: "inbound_content",
  projectType: "consultoria_especializada",
  projectNeed: "",
  estimatedBudgetBRL: "",
  estimatedMrrBRL: "",
};

const inputClass =
  "w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400";

const labelClass = "block text-xs font-medium uppercase tracking-wide text-slate-400";

export default function LeadQualificationForm({ onLeadCreated }: { onLeadCreated?: () => void }) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadLeads = useCallback(async () => {
    await Promise.resolve();
    try {
      const res = await fetch("/api/business/leads", {
        headers: { "Cache-Control": "no-store" },
      });
      const json = (await res.json()) as { ok: boolean; data?: LeadRecord[] };
      if (json.ok && json.data) setLeads(json.data);
    } catch {
      // silencioso: a lista é secundária ao formulário
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      await Promise.resolve();
      if (cancelled) return;
      await loadLeads();
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [loadLeads]);

  const set = (field: keyof FormState) => (value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const payload = {
        companyName: form.companyName,
        contactName: form.contactName,
        contactEmail: form.contactEmail,
        segment: form.segment,
        channel: form.channel,
        projectType: form.projectType,
        projectNeed: form.projectNeed,
        estimatedBudgetBRL: form.estimatedBudgetBRL === "" ? null : Number(form.estimatedBudgetBRL),
        estimatedMrrBRL: form.estimatedMrrBRL === "" ? null : Number(form.estimatedMrrBRL),
      };
      const res = await fetch("/api/business/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok: boolean; error?: string; data?: LeadRecord };
      if (!res.ok || !json.ok) {
        setError(json.error ?? "Não foi possível registrar o lead.");
        return;
      }
      setSuccess(`Lead "${json.data?.companyName}" registrado com sucesso.`);
      setForm(EMPTY_FORM);
      await loadLeads();
      onLeadCreated?.();
    } catch {
      setError("Falha de rede ao registrar o lead.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className="w-full space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-2xl sm:p-6"
      aria-labelledby="lead-form-title"
    >
      <header>
        <h2 id="lead-form-title" className="text-lg font-bold text-slate-100 sm:text-xl">
          Qualificação de Leads (B2B)
        </h2>
        <p className="text-xs text-slate-400 sm:text-sm">
          Registre empresas potenciais de engenharia especializada — dados vão direto para o funil
          e para o cálculo de conversão.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">
          {success}
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate={false}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lead-company" className={labelClass}>Empresa *</label>
            <input
              id="lead-company"
              type="text"
              required
              maxLength={160}
              value={form.companyName}
              onChange={(e) => set("companyName")(e.target.value)}
              placeholder="Ex.: Construtora Horizonte Ltda."
              className={`mt-1 ${inputClass}`}
            />
          </div>
          <div>
            <label htmlFor="lead-contact" className={labelClass}>Contato *</label>
            <input
              id="lead-contact"
              type="text"
              required
              maxLength={160}
              value={form.contactName}
              onChange={(e) => set("contactName")(e.target.value)}
              placeholder="Nome do decisor"
              className={`mt-1 ${inputClass}`}
            />
          </div>
        </div>

        <div>
          <label htmlFor="lead-email" className={labelClass}>E-mail corporativo *</label>
          <input
            id="lead-email"
            type="email"
            required
            maxLength={190}
            value={form.contactEmail}
            onChange={(e) => set("contactEmail")(e.target.value)}
            placeholder="decisor@empresa.com.br"
            className={`mt-1 ${inputClass}`}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="lead-segment" className={labelClass}>Segmento *</label>
            <select
              id="lead-segment"
              value={form.segment}
              onChange={(e) => set("segment")(e.target.value)}
              className={`mt-1 ${inputClass}`}
            >
              {SEGMENTS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lead-channel" className={labelClass}>Canal de origem *</label>
            <select
              id="lead-channel"
              value={form.channel}
              onChange={(e) => set("channel")(e.target.value)}
              className={`mt-1 ${inputClass}`}
            >
              {CHANNELS.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lead-type" className={labelClass}>Tipo de projeto *</label>
            <select
              id="lead-type"
              value={form.projectType}
              onChange={(e) => set("projectType")(e.target.value)}
              className={`mt-1 ${inputClass}`}
            >
              {PROJECT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="lead-need" className={labelClass}>Necessidade do projeto *</label>
          <textarea
            id="lead-need"
            required
            rows={3}
            maxLength={2000}
            value={form.projectNeed}
            onChange={(e) => set("projectNeed")(e.target.value)}
            placeholder="Ex.: Precisa dimensionar e monetizar captura de energia em 12 usinas…"
            className={`mt-1 ${inputClass} resize-y`}
          />
          <p className="mt-1 text-[11px] text-slate-500">
            {form.projectNeed.length}/2000 caracteres — detalhe o problema técnico que a consultoria resolve.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="lead-budget" className={labelClass}>Orçamento estimado (R$)</label>
            <input
              id="lead-budget"
              type="number"
              min="0"
              step="0.01"
              value={form.estimatedBudgetBRL}
              onChange={(e) => set("estimatedBudgetBRL")(e.target.value)}
              placeholder="Ex.: 50000"
              className={`mt-1 ${inputClass}`}
            />
          </div>
          <div>
            <label htmlFor="lead-mrr" className={labelClass}>MRR potencial (R$/mês)</label>
            <input
              id="lead-mrr"
              type="number"
              min="0"
              step="0.01"
              value={form.estimatedMrrBRL}
              onChange={(e) => set("estimatedMrrBRL")(e.target.value)}
              placeholder="Ex.: 1200"
              className={`mt-1 ${inputClass}`}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[44px] w-full rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 sm:w-auto sm:px-6"
        >
          {submitting ? "Registrando…" : "Registrar lead"}
        </button>
      </form>

      {leads.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <p className="text-xs uppercase tracking-wider text-slate-500">
            Últimos leads registrados ({leads.length})
          </p>
          <ul className="mt-2 divide-y divide-slate-800">
            {leads.slice(0, 5).map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm">
                <span className="font-medium text-slate-200">{l.companyName}</span>
                <span className="text-xs text-slate-400">
                  {l.segment} • {l.status} •{" "}
                  {new Date(l.firstTouchAt).toLocaleDateString("pt-BR")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
