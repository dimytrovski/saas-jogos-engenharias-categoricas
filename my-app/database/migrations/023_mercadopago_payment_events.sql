ALTER TABLE live_access_passes
  MODIFY status ENUM('pending', 'active', 'expired', 'revoked') NOT NULL DEFAULT 'active';

CREATE TABLE IF NOT EXISTS mercadopago_payment_events (
  payment_id VARCHAR(80) NOT NULL,
  organization_id BIGINT UNSIGNED NOT NULL,
  pass_code VARCHAR(120) NOT NULL,
  transaction_amount DECIMAL(10,2) NOT NULL,
  currency_id CHAR(3) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (payment_id),
  KEY idx_mp_payment_pass (organization_id, pass_code),
  CONSTRAINT fk_mp_payment_org FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
