import mysql from "mysql2/promise";

declare global {
  // eslint-disable-next-line no-var
  var __progressDigestPool: mysql.Pool | undefined;
}

export async function getDigestPool(): Promise<mysql.Pool> {
  if (global.__progressDigestPool) {
    return global.__progressDigestPool;
  }

  const host = process.env.DB_HOST?.trim() || process.env.MYSQL_HOST?.trim();
  const user = process.env.DB_USER?.trim() || process.env.MYSQL_USER?.trim();
  const password = process.env.DB_PASSWORD ?? process.env.MYSQL_PASSWORD;
  const database = process.env.DB_NAME?.trim() || process.env.MYSQL_DATABASE?.trim();
  const port = Number(process.env.DB_PORT || process.env.MYSQL_PORT);
  const missing = [
    !host && "DB_HOST",
    !user && "DB_USER",
    !password && "DB_PASSWORD",
    !database && "DB_NAME",
    !process.env.DB_PORT && !process.env.MYSQL_PORT && "DB_PORT",
  ].filter(Boolean);

  if (missing.length > 0) {
    throw new Error(`Missing required database environment variables: ${missing.join(", ")}.`);
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("DB_PORT must be a valid TCP port.");
  }

  const pool = mysql.createPool({
    host: host!,
    port,
    user: user!,
    password: password!,
    database: database!,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 4000,
    dateStrings: true,
  });
  global.__progressDigestPool = pool;
  return pool;
}
