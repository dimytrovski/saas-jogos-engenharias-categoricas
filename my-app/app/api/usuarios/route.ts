import type { ResultSetHeader } from "mysql2/promise";
import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth/password";
import { getPool } from "@/lib/db";

export const runtime = "nodejs";

const PLATFORMS = ["CLOUD_GAMING", "PC", "PS5", "XBOX_SERIES"] as const;
const POSITIONS = ["FLEX", "GOL", "ZAG", "LAT", "VOL", "MEI", "ATA"] as const;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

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

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "O corpo da solicitação não é JSON válido." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Informe os dados do cadastro." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const nomeCompleto = getString(input.nome_completo);
  const nickname = getString(input.nickname);
  const email = getString(input.email).toLowerCase();
  const password = typeof input.senha === "string" ? input.senha : "";
  const cpf = getString(input.cpf).replace(/\D/g, "");
  const telefone = getString(input.telefone_whatsapp);
  const dataNascimento = getString(input.data_nascimento);
  const plataforma = getString(input.plataforma_principal) || "CLOUD_GAMING";
  const posicao = getString(input.posicao_preferida) || "FLEX";
  const chavePix = getString(input.chave_pix);

  if (
    !nomeCompleto ||
    !nickname ||
    !email ||
    !password ||
    !cpf ||
    !telefone ||
    !dataNascimento
  ) {
    return NextResponse.json(
      { error: "Preencha todos os campos obrigatórios." },
      { status: 400 },
    );
  }

  if (nomeCompleto.length > 150 || nickname.length > 50 || email.length > 180) {
    return NextResponse.json({ error: "Um ou mais campos excedem o limite permitido." }, { status: 400 });
  }
  if (!EMAIL_PATTERN.test(email)) {
    return NextResponse.json({ error: "Informe um e-mail válido." }, { status: 400 });
  }
  if (password.length < 8 || password.length > 128) {
    return NextResponse.json(
      { error: "A senha deve ter entre 8 e 128 caracteres." },
      { status: 400 },
    );
  }
  if (cpf.length !== 11) {
    return NextResponse.json({ error: "Informe um CPF com 11 dígitos." }, { status: 400 });
  }
  if (telefone.length > 20 || chavePix.length > 150) {
    return NextResponse.json({ error: "Um ou mais campos excedem o limite permitido." }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataNascimento)) {
    return NextResponse.json({ error: "Informe uma data de nascimento válida." }, { status: 400 });
  }
  const birthDate = new Date(`${dataNascimento}T00:00:00.000Z`);
  if (
    Number.isNaN(birthDate.getTime()) ||
    birthDate.toISOString().slice(0, 10) !== dataNascimento ||
    birthDate.getTime() > Date.now()
  ) {
    return NextResponse.json({ error: "Informe uma data de nascimento válida." }, { status: 400 });
  }
  if (!(PLATFORMS as readonly string[]).includes(plataforma)) {
    return NextResponse.json({ error: "A plataforma selecionada não é válida." }, { status: 400 });
  }
  if (!(POSITIONS as readonly string[]).includes(posicao)) {
    return NextResponse.json({ error: "A posição selecionada não é válida." }, { status: 400 });
  }

  let senhaHash: string;
  try {
    senhaHash = await hashPassword(password);
  } catch (error) {
    console.error("[POST /api/usuarios] Falha ao preparar o hash da senha.", error);
    return NextResponse.json(
      { error: "O serviço de autenticação não está configurado corretamente." },
      { status: 503 },
    );
  }

  try {
    await getPool().execute<ResultSetHeader>(
      `INSERT INTO usuarios (
        nome_completo,
        nickname,
        email,
        senha_hash,
        cpf,
        telefone_whatsapp,
        data_nascimento,
        plataforma_principal,
        posicao_preferida,
        chave_pix
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nomeCompleto,
        nickname,
        email,
        senhaHash,
        cpf,
        telefone,
        dataNascimento,
        plataforma,
        posicao,
        chavePix || null,
      ],
    );

    return NextResponse.json(
      { message: "Cadastro realizado. Agora entre com seu e-mail e senha." },
      { status: 201 },
    );
  } catch (error) {
    const code = getErrorCode(error);
    if (code === "ER_DUP_ENTRY") {
      return NextResponse.json(
        { error: "E-mail, nickname ou CPF já cadastrado." },
        { status: 409 },
      );
    }

    console.error("[POST /api/usuarios] Falha ao gravar o cadastro no MySQL.", { code });
    return NextResponse.json(
      { error: "Não foi possível salvar o cadastro no banco de dados." },
      { status: 500 },
    );
  }
}
