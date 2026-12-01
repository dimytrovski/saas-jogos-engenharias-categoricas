import { NextRequest, NextResponse } from "next/server";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";
import {
  LeadValidationError,
  createLead,
  listRecentLeads,
  validateLeadInput,
} from "@/lib/business-leads";

export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const leads = await listRecentLeads(20);
    return NextResponse.json(
      { ok: true, data: leads },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[GET /api/business/leads] Falha ao listar leads.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { ok: false, error: "Não foi possível carregar os leads." },
      { status: 503 },
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await getCurrentAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Autenticação necessária." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const body: unknown = await req.json().catch(() => null);
    const input = validateLeadInput(body);
    const lead = await createLead(input, user.id);

    return NextResponse.json(
      { ok: true, data: lead },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof LeadValidationError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[POST /api/business/leads] Falha ao registrar lead.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { ok: false, error: "Não foi possível registrar o lead." },
      { status: 503 },
    );
  }
}
