-- 025: Ingestão automatizada de leads e custos via webhooks (tráfego/CRM).
-- Autenticação: token de ingestão (SHA-256 armazenado) OU assinatura HMAC-SHA256
-- do corpo cru (cabeçalho x-ingest-signature). Sem fallbacks de segredo.

CREATE TABLE IF NOT EXISTS ingest_tokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_hash CHAR(64) NOT NULL UNIQUE,
  label VARCHAR(120) NOT NULL,
  scope ENUM('leads', 'costs', 'all') NOT NULL DEFAULT 'all',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_ingest_token_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Idempotência: um external_id nunca é processado duas vezes.
CREATE TABLE IF NOT EXISTS ingest_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source VARCHAR(60) NOT NULL,
  external_id VARCHAR(190) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  processed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ingest_source_external (source, external_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Integração idempotente de custos de aquisição: external_ref evita duplicar gasto.
ALTER TABLE acquisition_costs
  ADD COLUMN IF NOT EXISTS external_ref VARCHAR(190) NULL,
  ADD COLUMN IF NOT EXISTS source VARCHAR(60) NULL,
  ADD UNIQUE KEY IF NOT EXISTS uq_cost_source_ref (source, external_ref);
