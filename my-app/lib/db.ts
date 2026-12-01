import mysql from "mysql2/promise";

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

let pool: mysql.Pool | null = null;

export function getDbConfig(): DbConfig {
  const host = process.env.DB_HOST;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_NAME;
  const portRaw = process.env.DB_PORT;

  const missing = [
    host ? null : "DB_HOST",
    portRaw ? null : "DB_PORT",
    user ? null : "DB_USER",
    password === undefined || password === "" ? "DB_PASSWORD" : null,
    database ? null : "DB_NAME",
  ].filter(Boolean) as string[];

  if (missing.length > 0) {
    throw new Error(
      `Missing or empty required database environment variables: ${missing.join(", ")}.`,
    );
  }

  const port = Number(portRaw);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error("DB_PORT must be a valid TCP port number.");
  }

  return { host: host as string, port, user: user as string, password: password as string, database: database as string };
}

export function getPool(): mysql.Pool {
  if (!pool) {
    const cfg = getDbConfig();
    pool = mysql.createPool({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      connectTimeout: 6000,
    });
  }
  return pool;
}

export async function getDbPool() {
  if (typeof getPool === "function") {
    return await getPool();
  }
  const { getDigestPool } = await import("./digest-db");
  return await getDigestPool();
}

export default getDbConfig;

