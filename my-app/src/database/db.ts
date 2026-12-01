import { Pool } from "pg";

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url || !url.trim()) {
    throw new Error(
      "DATABASE_URL is required and must be provided via environment variables.",
    );
  }
  return url.trim();
}

export const pool = new Pool({
  connectionString: getDatabaseUrl(),
});

export async function ensureAssetTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS protected_assets (
      id SERIAL PRIMARY KEY,
      asset_hash VARCHAR(66) UNIQUE NOT NULL,
      creator_address VARCHAR(120) NOT NULL,
      prompt TEXT NOT NULL,
      origin_ip VARCHAR(64),
      size_bytes INTEGER NOT NULL,
      tx_hash VARCHAR(66),
      chain_id INTEGER,
      registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    ALTER TABLE protected_assets
    ADD COLUMN IF NOT EXISTS tx_hash VARCHAR(66),
    ADD COLUMN IF NOT EXISTS chain_id INTEGER;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS asset_licenses (
      id SERIAL PRIMARY KEY,
      asset_hash VARCHAR(66) NOT NULL REFERENCES protected_assets(asset_hash) ON DELETE CASCADE,
      licensee_address VARCHAR(120) NOT NULL,
      license_type VARCHAR(32) NOT NULL DEFAULT 'commercial',
      revenue_share_bps INTEGER NOT NULL DEFAULT 0,
      status VARCHAR(24) NOT NULL DEFAULT 'active',
      granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (asset_hash, licensee_address, license_type)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS asset_usage_logs (
      id SERIAL PRIMARY KEY,
      asset_hash VARCHAR(66) NOT NULL REFERENCES protected_assets(asset_hash) ON DELETE CASCADE,
      actor_address VARCHAR(120) NOT NULL,
      context_tag VARCHAR(120) NOT NULL DEFAULT 'gameplay',
      is_authorized BOOLEAN NOT NULL DEFAULT FALSE,
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}
