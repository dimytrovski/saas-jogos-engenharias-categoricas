import { NextResponse } from "next/server";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";
import { getBusinessMetrics } from "@/lib/business-metrics";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await getCurrentAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const windowParam = Number(new URL(request.url).searchParams.get("windowDays") ?? 90);
  const windowDays = Number.isInteger(windowParam) && windowParam >= 7 && windowParam <= 365 ? windowParam : 90;

  try {
    const metrics = await getBusinessMetrics(windowDays);
    return NextResponse.json(
      { ok: true, data: metrics },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[GET /api/business/metrics] Falha ao calcular métricas.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { ok: false, error: "Não foi possível calcular as métricas de negócio." },
      { status: 503 },
    );
  }
}
