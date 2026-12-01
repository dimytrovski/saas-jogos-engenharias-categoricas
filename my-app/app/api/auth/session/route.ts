import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_SESSION_COOKIE,
  getSessionCookieOptions,
  verifySessionToken,
} from "@/lib/auth/session";
import { findActiveUserById } from "@/lib/auth/users";

export const runtime = "nodejs";

function clearSession(response: NextResponse): NextResponse {
  response.cookies.set(AUTH_SESSION_COOKIE, "", {
    ...getSessionCookieOptions(),
    maxAge: 0,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get(AUTH_SESSION_COOKIE)?.value;
  if (!token) {
    return NextResponse.json(
      { error: "A sessão não está autenticada." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const userId = await verifySessionToken(token);
    if (!userId) {
      return clearSession(
        NextResponse.json(
          { error: "A sessão expirou ou é inválida." },
          { status: 401, headers: { "Cache-Control": "no-store" } },
        ),
      );
    }

    const user = await findActiveUserById(userId);
    if (!user) {
      return clearSession(
        NextResponse.json(
          { error: "A conta não está mais ativa." },
          { status: 401, headers: { "Cache-Control": "no-store" } },
        ),
      );
    }

    return NextResponse.json(
      { user },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[GET /api/auth/session] Falha ao carregar a sessão.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Não foi possível validar a sessão." },
      { status: 503 },
    );
  }
}
