import { redirect } from "next/navigation";
import Link from "next/link";
import BusinessMetricsPanel from "@/components/BusinessMetricsPanel";
import LeadQualificationForm from "@/components/LeadQualificationForm";
import LogoutButton from "@/components/LogoutButton";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";

export default async function DashboardPage() {
  const user = await getCurrentAuthenticatedUser();
  if (!user) {
    redirect("/login?next=%2Fdashboard");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col items-center bg-slate-950 px-3 py-6 text-slate-100 sm:px-6 sm:py-10">
      <section className="w-full space-y-6 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-2xl sm:p-6 lg:p-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold tracking-[0.28em] text-cyan-300">
              SYNSTROM • CORE
            </p>
            <h1 className="mt-2 text-2xl font-bold">Bem-vindo, {user.nomeCompleto}</h1>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/billing"
              className="rounded-lg border border-cyan-400/40 px-4 py-2 text-sm font-semibold text-cyan-200 hover:bg-cyan-400/10"
            >
              Faturamento
            </Link>
            <LogoutButton />
          </div>
        </header>

        <dl className="grid gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Nickname</dt>
            <dd className="mt-1 font-medium text-slate-200">{user.nickname}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">E-mail</dt>
            <dd className="mt-1 break-all font-medium text-slate-200">{user.email}</dd>
          </div>
        </dl>

        <p role="status" className="text-sm text-emerald-300">
          Sessão autenticada e sincronizada com o MySQL.
        </p>

        <BusinessMetricsPanel />

        <LeadQualificationForm />
      </section>
    </main>
  );
}
