"use client";

import React, { useState } from "react";

type Phase = "inscricoes" | "votacao" | "resultados";

interface PhaseData {
  id: Phase;
  label: string;
  badge: string;
  headline: string;
  subline: string;
  cta: string;
  progress: number;
}

const PHASES: PhaseData[] = [
  {
    id: "inscricoes",
    label: "01. Inscrições Abertas",
    badge: "FASE ATUAL",
    headline: "Envie sua Arte Digital & Licencie sua Obra",
    subline: "Submissão com proteção de direitos autorais e validação instantânea.",
    cta: "Submeter Obra Agora",
    progress: 35,
  },
  {
    id: "votacao",
    label: "02. Votação Pública",
    badge: "EM BREVE",
    headline: "Curadoria ao Vivo pela Comunidade",
    subline: "Espectadores validam passes e impulsionam os finalistas em tempo real.",
    cta: "Explorar Galeria",
    progress: 70,
  },
  {
    id: "resultados",
    label: "03. Premiação & Gala",
    badge: "ENCERRAMENTO",
    headline: "Anúncio Oficial e Distribuição de Royalties",
    subline: "Transmissão ao vivo com repasse automático aos artistas vencedores.",
    cta: "Ver Hall da Fama",
    progress: 100,
  },
];

const PRESS_CLIPPINGS = [
  {
    outlet: "DIÁRIO CRIATIVO",
    date: "EDIÇÃO ESPECIAL • NOV 2026",
    title: "Nova plataforma revoluciona o licenciamento de artistas digitais ao vivo",
    highlight: "+140% de engajamento em transmissões interativas",
    accent: "from-amber-400 to-orange-500",
  },
  {
    outlet: "GAZETA TECH & ARTE",
    date: "CADERNO CULTURA",
    title: "Concurso nacional integra passes digitais e proteção de copyright em segundos",
    highlight: "Destaque na semana de inovação criativa",
    accent: "from-cyan-400 to-blue-600",
  },
  {
    outlet: "REVISTA PIXEL",
    date: "CAPA • TENDÊNCIAS",
    title: "O fim das interfaces burocráticas: arte e dopamina visual no centro do palco",
    highlight: "Eleita melhor experiência UX para criadores",
    accent: "from-emerald-400 to-teal-600",
  },
];

export default function ContestEditorialShowcase() {
  const [activePhase, setActivePhase] = useState<Phase>("inscricoes");
  const current = PHASES.find((p) => p.id === activePhase) || PHASES[0];

  return (
    <section className="w-full max-w-6xl mx-auto px-4 py-10 space-y-10 text-slate-100">
      {/* Navegação por Período / Fase do Concurso */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            {/* Ícone SVG Dinâmico */}
            <svg className="w-8 h-8 text-amber-400 animate-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l2.4 4.86L20 8.67l-4 3.9.94 5.5L12 15.47l-4.94 2.6.94-5.5-4-3.9 5.6-.81L12 3z" />
            </svg>
            <div>
              <span className="text-xs uppercase tracking-widest text-amber-400 font-semibold">
                Concurso de Artistas Digitais
              </span>
              <h2 className="text-xl font-bold text-white">Linha do Tempo Interativa</h2>
            </div>
          </div>

          {/* Seletor de Período */}
          <div className="flex flex-wrap gap-2 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
            {PHASES.map((phase) => {
              const isSelected = phase.id === activePhase;
              return (
                <button
                  key={phase.id}
                  onClick={() => setActivePhase(phase.id)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-300 cursor-pointer ${
                    isSelected
                      ? "bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-bold shadow-lg scale-105"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/60"
                  }`}
                >
                  {phase.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Barra de Progresso Visual */}
        <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden mb-6">
          <div
            className="bg-gradient-to-r from-amber-400 via-orange-500 to-pink-500 h-full transition-all duration-500"
            style={{ width: `${current.progress}%` }}
          />
        </div>

        {/* Card de Destaque da Fase Selecionada */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 bg-slate-950/70 border border-slate-800/80 rounded-xl p-6">
          <div className="space-y-2">
            <span className="inline-block px-3 py-1 text-xs font-bold tracking-wider uppercase rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {current.badge}
            </span>
            <h3 className="text-2xl font-extrabold text-white">{current.headline}</h3>
            <p className="text-slate-400 text-sm max-w-2xl">{current.subline}</p>
          </div>

          <button className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-slate-950 font-bold hover:bg-amber-400 transition-all duration-200 shadow-lg hover:shadow-amber-500/25 cursor-pointer">
            <span>{current.cta}</span>
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Imagens Virtualizadas de Jornais (Vitrine de Imprensa) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold tracking-wide text-slate-200 flex items-center gap-2">
            <svg className="w-5 h-5 text-cyan-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <line x1="7" y1="8" x2="17" y2="8" />
              <line x1="7" y1="12" x2="13" y2="12" />
              <line x1="7" y1="16" x2="11" y2="16" />
            </svg>
            Na Imprensa & Destaques Editoriais
          </h3>
          <span className="text-xs text-slate-400">Edições virtualizadas em tempo real</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {PRESS_CLIPPINGS.map((paper, idx) => (
            <article
              key={idx}
              className="group relative bg-[#f7f4eb] text-slate-900 rounded-xl p-5 shadow-xl border-2 border-slate-300/80 transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl overflow-hidden"
            >
              {/* Faixa superior colorida de edição */}
              <div className={`absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r ${paper.accent}`} />

              {/* Cabeçalho estilo jornal impresso */}
              <div className="border-b-2 border-slate-900 pb-2 mb-3 flex items-center justify-between">
                <span className="font-serif font-black tracking-tight text-sm uppercase">
                  {paper.outlet}
                </span>
                <span className="text-[10px] font-mono text-slate-600">{paper.date}</span>
              </div>

              {/* Ilustração SVG virtualizada representando a capa/foto do jornal */}
              <div className="w-full h-28 mb-3 rounded-lg bg-slate-900 flex items-center justify-center relative overflow-hidden">
                <svg className="w-full h-full opacity-85 group-hover:scale-110 transition-transform duration-500" viewBox="0 0 200 100" fill="none">
                  <circle cx="45" cy="50" r="32" fill="url(#grad1)" />
                  <rect x="95" y="22" width="85" height="12" rx="3" fill="#e2e8f0" fillOpacity="0.8" />
                  <rect x="95" y="42" width="65" height="8" rx="2" fill="#94a3b8" fillOpacity="0.6" />
                  <rect x="95" y="56" width="75" height="8" rx="2" fill="#94a3b8" fillOpacity="0.6" />
                  <path d="M25 65 L45 35 L65 65 Z" fill="#ffffff" fillOpacity="0.9" />
                  <defs>
                    <linearGradient id="grad1" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#f59e0b" />
                      <stop offset="100%" stopColor="#ec4899" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>

              {/* Manchete editorial */}
              <h4 className="font-serif font-bold text-base leading-snug mb-2 group-hover:text-orange-700 transition-colors">
                “{paper.title}”
              </h4>

              {/* Selo de destaque */}
              <div className="pt-2 border-t border-slate-300 flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>{paper.highlight}</span>
                <span className="text-orange-600 font-bold">Ler →</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
