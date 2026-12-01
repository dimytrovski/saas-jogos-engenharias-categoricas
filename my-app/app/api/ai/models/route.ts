import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";
import type { AuthenticatedUser } from "@/lib/auth/users";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface GoogleModelOption {
  name: string;
  displayName: string;
  description: string;
  supportedActions: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

export async function GET() {
  let user: AuthenticatedUser | null;
  try {
    user = await getCurrentAuthenticatedUser();
  } catch (error) {
    console.error("[GET /api/ai/models] Falha ao validar a sessão.", {
      errorName: error instanceof Error ? error.name : "UnknownError"
    });
    return NextResponse.json(
      { error: "Não foi possível validar a sessão da aplicação." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!user) {
    return NextResponse.json(
      { error: "Faça login na aplicação para consultar o catálogo de modelos." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY não está configurada no ambiente do servidor. Adicione a chave do Google AI Studio ao .env.local e reinicie o servidor."
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    const models: GoogleModelOption[] = [];

    for await (const model of pager) {
      if (!model.name) continue;

      models.push({
        name: model.name,
        displayName: model.displayName?.trim() || model.name,
        description: model.description?.trim() || "",
        supportedActions: model.supportedActions ?? [],
        inputTokenLimit: model.inputTokenLimit,
        outputTokenLimit: model.outputTokenLimit
      });
    }

    models.sort((left, right) =>
      left.displayName.localeCompare(right.displayName)
    );

    return NextResponse.json(
      { models },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const details =
      error instanceof Error
        ? error.message.split(apiKey).join("[redacted]").trim()
        : "Erro desconhecido ao consultar a API.";

    console.error("Falha ao consultar modelos do Google AI Studio:", details);

    return NextResponse.json(
      {
        error: "Não foi possível consultar os modelos do Google AI Studio.",
        details
      },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
