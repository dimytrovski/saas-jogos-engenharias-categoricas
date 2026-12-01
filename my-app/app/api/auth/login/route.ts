import { NextRequest, NextResponse } from "next/server";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  AUTH_SESSION_COOKIE,
  getSessionCookieOptions,
  createSessionToken,
} from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import {
  findUserCredentialByEmail,
  toPublicUser,
} from "@/lib/auth/users";

export const runtime = "nodejs";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getErrorCode(error: unknown): string | null {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return null;
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "O corpo da solicitação não é JSON válido." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Informe e-mail e senha." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.senha === "string" ? input.senha : "";
  if (
    email.length > 180 ||
    !EMAIL_PATTERN.test(email) ||
    password.length === 0 ||
    password.length > 128
  ) {
    return NextResponse.json({ error: "E-mail ou senha inválidos." }, { status: 400 });
  }

  try {
    const user = await findUserCredentialByEmail(email);
    if (!user || !user.ativo) {
      return NextResponse.json({ error: "E-mail ou senha inválidos." }, { status: 401 });
    }

    const verification = await verifyPassword(password, user.senha_hash);
    if (!verification.valid) {
      return NextResponse.json({ error: "E-mail ou senha inválidos." }, { status: 401 });
    }

    if (verification.needsRehash) {
      const updatedHash = await hashPassword(password);
      await getPool().execute(
        "UPDATE usuarios SET senha_hash = ? WHERE id = ? AND senha_hash = ?",
        [updatedHash, user.id, user.senha_hash],
      );
    }

    const token = await createSessionToken(user.id);
    const response = NextResponse.json(
      { user: toPublicUser(user) },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(AUTH_SESSION_COOKIE, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    const code = getErrorCode(error);
    console.error("[POST /api/auth/login] Falha ao autenticar o usuário.", {
      code,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Não foi possível concluir o login. Verifique a configuração do serviço." },
      { status: 503 },
    );
  }
}
