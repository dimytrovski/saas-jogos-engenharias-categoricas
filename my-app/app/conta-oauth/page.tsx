import React from "react";
import SynStromInitialMenu from "@/components/SynStromInitialMenu";
import { resolveActiveContext } from "@/core/tenant/active-context";
import OAuthAccountLinkForm from "@/modules/auth/ui/OAuthAccountLinkForm";

interface ContaOAuthPageProps {
  searchParams?: Promise<{
    tenantId?: string;
    userId?: string;
    role?: string;
  }>;
}

export default async function ContaOAuthPage({ searchParams }: ContaOAuthPageProps) {
  const resolvedParams = searchParams ? await searchParams : undefined;
  const activeCtx = resolveActiveContext({
    tenantId: resolvedParams?.tenantId,
    userId: resolvedParams?.userId,
    role: resolvedParams?.role,
  });

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 pb-14">
      <SynStromInitialMenu appState="online" cycleIntervalMs={4500} />

      <div className="mx-auto max-w-4xl px-4 pt-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/50 px-4 py-3 text-xs text-slate-300">
          <div>
            <span className="text-slate-400">Contexto Ativo • Tenant: </span>
            <strong className="text-cyan-300">{activeCtx.tenantId}</strong>
          </div>
          <div>
            <span className="text-slate-400">Usuário: </span>
            <strong className="text-amber-300">{activeCtx.userId}</strong>
          </div>
          <div>
            <span className="text-slate-400">Papel: </span>
            <strong className="text-emerald-300">{activeCtx.role}</strong>
          </div>
        </div>

        <OAuthAccountLinkForm
          defaultTenantId={activeCtx.tenantId}
          defaultUserId={activeCtx.userId}
          defaultRole={activeCtx.role}
        />
      </div>
    </main>
  );
}
