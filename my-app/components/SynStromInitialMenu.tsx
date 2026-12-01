"use client";

import React, { useEffect, useState } from "react";

export type AppRuntimeState = "online" | "degraded" | "offline";

export interface InitialRouteItem {
  id: string;
  label: string;
  href: string;
  tag: string;
}

interface SynStromInitialMenuProps {
  appState?: AppRuntimeState;
  cycleIntervalMs?: number;
  routes?: InitialRouteItem[];
}

const DEFAULT_ROUTES: InitialRouteItem[] = [
  { id: "receita", label: "Receita & Conversão ao Vivo", href: "/receita", tag: "FLUXO" },
  { id: "concurso", label: "Concurso de Artistas Digitais", href: "/concurso-artistas", tag: "CONCURSO" },
  { id: "lives", label: "Radar de Transmissão & Lives", href: "/lives", tag: "RADAR" },
  { id: "passes", label: "Estúdio de Passes & Licenças", href: "/estudio", tag: "LICENÇAS" },
  { id: "pagamentos", label: "Central de Pagamentos & Cofre", href: "/pagamentos", tag: "PAYOUTS" },
];

const TEMPORAL_PALETTES = [
  {
    name: "Pulso Solar",
    textGradient: "from-amber-300 via-orange-400 to-rose-400",
    borderGlow: "border-amber-400/50 shadow-[0_0_24px_rgba(251,146,60,0.22)]",
    dotColor: "bg-amber-400",
    pillBg: "bg-amber-500/15 text-amber-200 border-amber-400/30",
  },
  {
    name: "Onda Ciano",
    textGradient: "from-cyan-300 via-sky-400 to-indigo-400",
    borderGlow: "border-cyan-400/50 shadow-[0_0_24px_rgba(34,211,238,0.22)]",
    dotColor: "bg-cyan-400",
    pillBg: "bg-cyan-500/15 text-cyan-200 border-cyan-400/30",
  },
  {
    name: "Aurora Esmeralda",
    textGradient: "from-emerald-300 via-teal-300 to-lime-300",
    borderGlow: "border-emerald-400/50 shadow-[0_0_24px_rgba(52,211,153,0.22)]",
    dotColor: "bg-emerald-400",
    pillBg: "bg-emerald-500/15 text-emerald-200 border-emerald-400/30",
  },
  {
    name: "Nebulosa Neon",
    textGradient: "from-fuchsia-300 via-purple-400 to-amber-300",
    borderGlow: "border-fuchsia-400/50 shadow-[0_0_24px_rgba(232,121,249,0.22)]",
    dotColor: "bg-fuchsia-400",
    pillBg: "bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-400/30",
  },
];

export default function SynStromInitialMenu({
  appState = "online",
  cycleIntervalMs = 4500,
  routes = DEFAULT_ROUTES,
}: SynStromInitialMenuProps) {
  const [timeStep, setTimeStep] = useState(0);

  useEffect(() => {
    const speedMultiplier =
      appState === "online" ? 1 : appState === "degraded" ? 1.8 : 3;

    const timer = setInterval(() => {
      setTimeStep((prev) => prev + 1);
    }, Math.round(cycleIntervalMs * speedMultiplier));

    return () => clearInterval(timer);
  }, [appState, cycleIntervalMs]);

  return (
    <nav
      aria-label="Menu Inicial SynStrom"
      className="w-full max-w-6xl mx-auto px-4 pt-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 px-1">
        <div className="flex items-center gap-2.5">
          <svg
            className="w-5 h-5 text-amber-300 transition-transform duration-700"
            style={{ transform: `rotate(${(timeStep * 45) % 360}deg)` }}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="9" strokeOpacity="0.35" />
            <path strokeLinecap="round" d="M12 3a9 9 0 0 1 9 9" />
          </svg>
          <span className="text-xs font-semibold uppercase tracking-widest text-slate-300">
            SynStrom • Menu Inicial
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span
            className={`inline-block w-2 h-2 rounded-full transition-colors duration-700 ${
              appState === "online"
                ? "bg-emerald-400 animate-pulse"
                : appState === "degraded"
                ? "bg-amber-400"
                : "bg-rose-500"
            }`}
          />
          <span>Estado: {appState.toUpperCase()}</span>
          <span>•</span>
          <span>
            Ciclo: {TEMPORAL_PALETTES[timeStep % TEMPORAL_PALETTES.length].name}
          </span>
        </div>
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {routes.map((route, idx) => {
          const paletteIndex = (timeStep + idx) % TEMPORAL_PALETTES.length;
          const palette = TEMPORAL_PALETTES[paletteIndex];

          const stateDimming =
            appState === "offline"
              ? "opacity-65 saturate-50"
              : appState === "degraded"
              ? "opacity-90 saturate-75"
              : "opacity-100 saturate-100";

          return (
            <li key={route.id} className="list-none">
              <a
                href={route.href}
                className={`group relative flex flex-col justify-between h-full rounded-2xl border bg-slate-900/85 p-4 backdrop-blur-md transition-all duration-700 ease-out hover:-translate-y-1 ${palette.borderGlow} ${stateDimming}`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full border transition-all duration-700 ${palette.pillBg}`}
                  >
                    {route.tag}
                  </span>
                  <span
                    className={`w-2 h-2 rounded-full transition-all duration-700 ${palette.dotColor}`}
                  />
                </div>

                <span
                  className={`bg-gradient-to-r ${palette.textGradient} bg-clip-text text-transparent font-bold text-sm leading-snug transition-all duration-700 ease-out group-hover:brightness-125`}
                >
                  {route.label}
                </span>

                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400 group-hover:text-white transition-colors duration-300">
                  <span>Abrir caminho</span>
                  <svg
                    className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                </div>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
