import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getDigestPool } from "@/lib/digest-db";

/**
 * Métricas de negócio calculadas AO VIVO do banco, conforme a realidade do
 * negócio: B2B, assinatura recorrente (organization_subscriptions), clientes
 * de engenharias ultra-especializadas, receita adicional por eventos/PiP
 * (live_revenue_splits.platform_amount_brl).
 *
 * Se o negócio ainda não faturou (fase de desenvolvimento), as métricas
 * voltam zeradas/nulas com o status "pre_revenue" — nunca inventam números.
 */

export type MetricStatus = "pre_revenue" | "early" | "operating";

export interface BusinessMetrics {
  status: MetricStatus;
  generatedAt: string;

  // ---- CAC ----
  cac: {
    totalAcquisitionCostBRL: number;
    newCustomersInWindow: number;
    cacBRL: number | null; // null quando não há clientes ganhos ou custo zero
    windowDays: number;
    byChannel: Array<{ channel: string; costBRL: number; wonLeads: number }>;
  };

  // ---- LTV ----
  ltv: {
    activeSubscriptions: number;
    averageMrrBRL: number;
    averageMonthlyChurnPct: number | null;
    ltvBRL: number | null; // MRR médio / churn médio (LTV simples de fluxo de caixa)
    arpuByTier: Array<{ planTier: string; subs: number; avgAmountBRL: number }>;
    additionalRevenuePlatformBRL: number; // platform_amount_brl de eventos (PiP)
  };

  // ---- Churn ----
  churn: {
    activeSubscriptions: number;
    canceledLast30Days: number;
    churnRate30dPct: number | null;
    canceledLast90Days: number;
    churnRate90dPct: number | null;
    downgradesPastDueLast30Days: number;
  };

  // ---- contexto ----
  pipeline: {
    totalLeads: number;
    wonLeads: number;
    lostLeads: number;
    conversionRatePct: number | null;
    stages: Array<{ status: string; count: number }>;
  };
}

interface CostRow extends RowDataPacket {
  channel: string;
  total_cost: string | number;
}
interface WonRow extends RowDataPacket {
  channel: string;
  won_count: string | number;
}
interface MrrRow extends RowDataPacket {
  subs: string | number;
  avg_amount: string | null;
  sum_amount: string | null;
}
interface TierRow extends RowDataPacket {
  plan_tier: string;
  subs: string | number;
  avg_amount: string | null;
}
interface ChurnRow extends RowDataPacket {
  canceled: string | number;
  active: string | number;
}
interface AdditionalRow extends RowDataPacket {
  total_platform: string | null;
}
interface LeadStageRow extends RowDataPacket {
  status: string;
  count: string | number;
}

const num = (v: string | number | null | undefined): number => Number(v ?? 0) || 0;

async function tableExists(pool: Awaited<ReturnType<typeof getDigestPool>>, table: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM information_schema.tables
     WHERE table_schema = DATABASE() AND table_name = ?`,
    [table],
  );
  return num((rows[0] as { n?: string | number } | undefined)?.n) > 0;
}

export async function getBusinessMetrics(windowDays = 90): Promise<BusinessMetrics> {
  const pool = await getDigestPool();
  const generatedAt = new Date().toISOString();

  const hasCosts = await tableExists(pool, "acquisition_costs");
  const hasLeads = await tableExists(pool, "acquisition_leads");

  // ---------- CAC ----------
  let totalAcquisitionCostBRL = 0;
  const byChannelCost = new Map<string, number>();
  const byChannelWon = new Map<string, number>();
  let newCustomersInWindow = 0;

  if (hasCosts) {
    const [costRows] = await pool.query<CostRow[]>(
      `SELECT channel, SUM(amount_brl) AS total_cost
       FROM acquisition_costs
       WHERE cost_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY channel`,
      [windowDays],
    );
    for (const r of costRows) {
      totalAcquisitionCostBRL += num(r.total_cost);
      byChannelCost.set(r.channel, num(r.total_cost));
    }
  }

  if (hasLeads) {
    const [wonRows] = await pool.query<WonRow[]>(
      `SELECT channel, COUNT(*) AS won_count
       FROM acquisition_leads
       WHERE status = 'won'
         AND won_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY channel`,
      [windowDays],
    );
    for (const r of wonRows) {
      newCustomersInWindow += num(r.won_count);
      byChannelWon.set(r.channel, num(r.won_count));
    }
  }

  const channels = new Set([...byChannelCost.keys(), ...byChannelWon.keys()]);
  const byChannel = [...channels].map((channel) => ({
    channel,
    costBRL: byChannelCost.get(channel) ?? 0,
    wonLeads: byChannelWon.get(channel) ?? 0,
  }));

  const cacBRL =
    newCustomersInWindow > 0 && totalAcquisitionCostBRL > 0
      ? totalAcquisitionCostBRL / newCustomersInWindow
      : null;

  // ---------- LTV ----------
  let activeSubscriptions = 0;
  let averageMrrBRL = 0;
  let averageMonthlyChurnPct: number | null = null;
  let ltvBRL: number | null = null;
  let additionalRevenuePlatformBRL = 0;

  const [mrrRows] = await pool.query<MrrRow[]>(
    `SELECT COUNT(*) AS subs, AVG(amount_brl) AS avg_amount, SUM(amount_brl) AS sum_amount
     FROM organization_subscriptions
     WHERE status IN ('active', 'trialing')`,
  );
  const mrrRow = mrrRows[0];
  activeSubscriptions = num(mrrRow?.subs);
  averageMrrBRL = num(mrrRow?.avg_amount);

  const [tierRows] = await pool.query<TierRow[]>(
    `SELECT plan_tier, COUNT(*) AS subs, AVG(amount_brl) AS avg_amount
     FROM organization_subscriptions
     WHERE status IN ('active', 'trialing')
     GROUP BY plan_tier`,
  );
  const arpuByTier = tierRows.map((r) => ({
    planTier: r.plan_tier,
    subs: num(r.subs),
    avgAmountBRL: num(r.avg_amount),
  }));

  const [c30Rows] = await pool.query<ChurnRow[]>(
    `SELECT
       SUM(CASE WHEN status = 'canceled' THEN 1 ELSE 0 END) AS canceled,
       SUM(CASE WHEN status IN ('active', 'trialing') THEN 1 ELSE 0 END) AS active
     FROM organization_subscriptions`,
  );
  const churn30 = num(c30Rows[0]?.canceled);
  const activeNow = num(c30Rows[0]?.active);

  if (churn30 > 0 && activeNow > 0) {
    averageMonthlyChurnPct = (churn30 / (churn30 + activeNow)) * 100;
  }

  if (averageMrrBRL > 0 && averageMonthlyChurnPct !== null && averageMonthlyChurnPct > 0) {
    // LTV = MRR médio / churn mensal (vida média em meses × MRR)
    ltvBRL = averageMrrBRL / (averageMonthlyChurnPct / 100);
  }

  try {
    const [addRows] = await pool.query<AdditionalRow[]>(
      `SELECT SUM(platform_amount_brl) AS total_platform FROM live_revenue_splits`,
    );
    additionalRevenuePlatformBRL = num(addRows[0]?.total_platform);
  } catch {
    additionalRevenuePlatformBRL = 0; // tabela ainda não migrada
  }

  // ---------- Churn por janelas ----------
  const [c90Rows] = await pool.query<ChurnRow[]>(
    `SELECT COUNT(*) AS canceled
     FROM organization_subscriptions
     WHERE status = 'canceled'
       AND updated_at >= DATE_SUB(NOW(), INTERVAL 90 DAY)`,
  );
  const canceled90 = num(c90Rows[0]?.canceled);
  const [pdRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n
     FROM organization_subscriptions
     WHERE status = 'past_due'
       AND updated_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)`,
  );
  const pastDue30 = num((pdRows[0] as { n?: string | number } | undefined)?.n);

  const churnRate = (canceled: number): number | null => {
    const base = activeNow + canceled;
    return base > 0 && canceled > 0 ? (canceled / base) * 100 : null;
  };

  // ---------- Pipeline ----------
  let totalLeads = 0;
  let wonLeads = 0;
  let lostLeads = 0;
  const stageCounts = new Map<string, number>();
  if (hasLeads) {
    const [leadRows] = await pool.query<LeadStageRow[]>(
      `SELECT status, COUNT(*) AS count
       FROM acquisition_leads
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
       GROUP BY status`,
      [windowDays],
    );
    for (const row of leadRows) {
      const count = num(row.count);
      stageCounts.set(row.status, count);
      totalLeads += count;
      if (row.status === "won") wonLeads = count;
      if (row.status === "lost") lostLeads = count;
    }
  }

  const stages = ["new", "contacted", "qualified", "trialing", "won", "lost"].map(
    (status) => ({ status, count: stageCounts.get(status) ?? 0 }),
  );

  const hasRevenue = activeSubscriptions > 0 || totalAcquisitionCostBRL > 0;
  const status: MetricStatus = !hasRevenue
    ? "pre_revenue"
    : activeSubscriptions >= 10
      ? "operating"
      : "early";

  return {
    status,
    generatedAt,
    cac: {
      totalAcquisitionCostBRL: Number(totalAcquisitionCostBRL.toFixed(2)),
      newCustomersInWindow,
      cacBRL: cacBRL !== null ? Number(cacBRL.toFixed(2)) : null,
      windowDays,
      byChannel,
    },
    ltv: {
      activeSubscriptions,
      averageMrrBRL: Number(averageMrrBRL.toFixed(2)),
      averageMonthlyChurnPct:
        averageMonthlyChurnPct !== null ? Number(averageMonthlyChurnPct.toFixed(2)) : null,
      ltvBRL: ltvBRL !== null ? Number(ltvBRL.toFixed(2)) : null,
      arpuByTier,
      additionalRevenuePlatformBRL: Number(additionalRevenuePlatformBRL.toFixed(2)),
    },
    churn: {
      activeSubscriptions: activeNow,
      canceledLast30Days: churn30,
      churnRate30dPct: churnRate(churn30) !== null ? Number(churnRate(churn30)!.toFixed(2)) : null,
      canceledLast90Days: canceled90,
      churnRate90dPct: churnRate(canceled90) !== null ? Number(churnRate(canceled90)!.toFixed(2)) : null,
      downgradesPastDueLast30Days: pastDue30,
    },
    pipeline: {
      totalLeads,
      wonLeads,
      lostLeads,
      conversionRatePct:
        totalLeads > 0 && wonLeads > 0 ? Number(((wonLeads / totalLeads) * 100).toFixed(2)) : null,
      stages,
    },
  };
}
