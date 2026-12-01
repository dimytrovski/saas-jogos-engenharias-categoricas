#!/usr/bin/env node
/**
 * Automatiza o setup do ciclo de vendas:
 *   1. Aplica migrations 024 (métricas) e 025 (ingestão).
 *   2. Gera o primeiro token de ingestão (imprime uma vez, só o hash vai ao banco).
 *   3. Gera o SQL/HTTP de exemplo para conectar o CRM/plataforma de tráfego.
 *
 * Uso:  node scripts/setup-business-metrics.mjs
 * Requer: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME no .env.local.
 * Sem fallbacks: se faltar env, o script falha imediatamente.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import crypto from "node:crypto";
import mysql from "mysql2/promise";

// ---- Carrega .env.local sem dependência externa ----
function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const path = resolve(process.cwd(), file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  }
}
loadEnv();

const required = ["DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME"];
const missing = required.filter((k) => !process.env[k] || !String(process.env[k]).trim());
if (missing.length > 0) {
  console.error(`✖ Variáveis de banco ausentes: ${missing.join(", ")}. Configure no .env.local.`);
  process.exit(1);
}

const port = Number(process.env.DB_PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("✖ DB_PORT inválido.");
  process.exit(1);
}

const migrations = [
  "database/migrations/024_business_metrics.sql",
  "database/migrations/025_ingest_webhooks.sql",
];

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 2,
  connectTimeout: 8000,
  multipleStatements: true,
});

try {
  // ---- 1. Migrations ----
  for (const file of migrations) {
    const sql = readFileSync(resolve(process.cwd(), file), "utf8");
    // Remove comentários de linha para execução multi-statement segura
    const clean = sql.replace(/^--.*$/gm, "").trim();
    await pool.query(clean);
    console.log(`✔ Migration aplicada: ${file}`);
  }

  // ---- 2. Token de ingestão (gera 1x; se já existir, mantém) ----
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token, "utf8").digest("hex");
  await pool.execute(
    `INSERT IGNORE INTO ingest_tokens (token_hash, label, scope) VALUES (?, 'setup-automated', 'all')`,
    [tokenHash],
  );
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n FROM ingest_tokens WHERE label = 'setup-automated' AND is_active = 1`,
  );
  const active = Number(rows[0]?.n ?? 0) > 0;

  console.log("");
  console.log("=".repeat(64));
  console.log("CONFIGURAÇÃO DA INTEGRAÇÃO (guarde agora — não aparece de novo):");
  console.log("=".repeat(64));
  if (active) {
    console.log(`INGEST_TOKEN (novo): ${token}`);
    console.log(`INGEST_WEBHOOK_SECRET: defina INGEST_WEBHOOK_SECRET no .env.local (≥32 bytes).`);
  } else {
    console.log(`Token 'setup-automated' inativo ou outro já ativo. Consulte ingest_tokens.`);
  }
  console.log("");
  console.log("Configurar no CRM/plataforma de tráfego:");
  console.log(`  POST https://SEU_DOMINIO/api/ingest/lead`);
  console.log(`  POST https://SEU_DOMINIO/api/ingest/cost`);
  console.log(`  Header: Authorization: Bearer ${active ? token : "<token-do-banco>"}`);
  console.log("");
  console.log("Exemplo de teste local (depois de subir o dev server):");
  console.log(
    `  curl -X POST http://localhost:3000/api/ingest/lead \\\n` +
    `    -H "Authorization: Bearer ${active ? token : "<token>"}" \\\n` +
    `    -H "Content-Type: application/json" \\\n` +
    `    -d '{"source":"custom","externalId":"test-1","companyName":"Teste Ltda","contactName":"Maria","contactEmail":"maria@teste.com","projectNeed":"Diagnostico energético inicial."}'`,
  );
  console.log("=".repeat(64));

  console.log("");
  console.log("✔ Ciclo automatizado: lead/custo → banco → painel (polling 60s). Pronto para o primeiro registro real.");
} catch (err) {
  if (err && typeof err === "object" && "code" in err && String(err.code).includes("ETIMEDOUT")) {
    console.error(`✖ Banco inacessível em ${process.env.DB_HOST}:${port} (ETIMEDOUT).`);
    console.error("  Verifique: firewall/liberado para seu IP, host correto, ou rede (VPN/VPN do provedor).");
    console.error("  Reexecute quando a conexão estiver disponível: npm run setup:business");
  } else {
    console.error("✖ Falha no setup:", err instanceof Error ? err.message : err);
  }
  process.exitCode = 1;
} finally {
  await pool.end().catch(() => {});
}
