import { NextResponse } from "next/server";
import {
  handleAdvanceContestPhase,
  handleGetContestPhase,
  mapDomainError,
} from "@/modules/contest/api/contest-phase.handler";
import type { ContestPhase } from "@/modules/contest/services/contest-phase.service";

const ALLOWED_PHASES: ContestPhase[] = ["inscricoes", "votacao", "resultados"];

export async function GET(request: Request) {
  try {
    const state = handleGetContestPhase(request.headers);
    return NextResponse.json({ ok: true, data: state }, { status: 200 });
  } catch (error) {
    const mapped = mapDomainError(error);
    return NextResponse.json({ ok: false, error: mapped.message }, { status: mapped.status });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { nextPhase?: ContestPhase };
    if (!body?.nextPhase || !ALLOWED_PHASES.includes(body.nextPhase)) {
      return NextResponse.json(
        { ok: false, error: "Campo nextPhase inválido. Use: inscricoes, votacao ou resultados." },
        { status: 400 }
      );
    }

    const updated = handleAdvanceContestPhase(request.headers, body.nextPhase);
    return NextResponse.json({ ok: true, data: updated }, { status: 200 });
  } catch (error) {
    const mapped = mapDomainError(error);
    return NextResponse.json({ ok: false, error: mapped.message }, { status: mapped.status });
  }
}
