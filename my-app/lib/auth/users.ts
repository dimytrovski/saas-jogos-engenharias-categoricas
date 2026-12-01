import type { RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";

export interface AuthenticatedUser {
  id: string;
  nomeCompleto: string;
  nickname: string;
  email: string;
}

export interface UserCredentialRecord extends RowDataPacket {
  id: string;
  nome_completo: string;
  nickname: string;
  email: string;
  senha_hash: string;
  ativo: number | boolean;
}

interface AuthenticatedUserRecord extends RowDataPacket {
  id: string;
  nome_completo: string;
  nickname: string;
  email: string;
}

function toAuthenticatedUser(row: AuthenticatedUserRecord): AuthenticatedUser {
  return {
    id: String(row.id),
    nomeCompleto: row.nome_completo,
    nickname: row.nickname,
    email: row.email,
  };
}

export async function findUserCredentialByEmail(
  email: string,
): Promise<UserCredentialRecord | null> {
  const [rows] = await getPool().execute<UserCredentialRecord[]>(
    `SELECT CAST(id AS CHAR) AS id, nome_completo, nickname, email, senha_hash, ativo
     FROM usuarios
     WHERE email = ?
     LIMIT 1`,
    [email],
  );
  return rows[0] ?? null;
}

export async function findActiveUserById(
  id: string,
): Promise<AuthenticatedUser | null> {
  const [rows] = await getPool().execute<AuthenticatedUserRecord[]>(
    `SELECT CAST(id AS CHAR) AS id, nome_completo, nickname, email
     FROM usuarios
     WHERE id = ? AND ativo = 1
     LIMIT 1`,
    [id],
  );
  const user = rows[0];
  return user ? toAuthenticatedUser(user) : null;
}

export function toPublicUser(row: UserCredentialRecord): AuthenticatedUser {
  return toAuthenticatedUser(row);
}
