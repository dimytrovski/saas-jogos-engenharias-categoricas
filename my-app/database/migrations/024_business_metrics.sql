-- 024: Métricas de negócio (CAC / LTV / churn) — aquisição B2B de engenharia especializada.
-- Fontes de verdade:
--   Receita recorrente  -> organization_subscriptions (amount_brl, status, current_period_end)
--   Eventos/one-off     -> live_revenue_splits (platform_amount_brl)
--   Custos de aquisição -> acquisition_costs (insertado por marketing/vendas)
--   Pipeline de leads   -> acquisition_leads (prospect -> organization quando fecha)

CREATE TABLE IF NOT EXISTS acquisition_costs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  campaign_name VARCHAR(160) NOT NULL DEFAULT 'inbound',
  channel ENUM('inbound_content', 'outbound_sales', 'paid_ads', 'event_conference', 'referral') NOT NULL DEFAULT 'inbound_content',
  amount_brl DECIMAL(12,2) NOT NULL,
  cost_date DATE NOT NULL,
  notes VARCHAR(400) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_acq_cost_date (cost_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS acquisition_leads (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_name VARCHAR(160) NOT NULL,
  segment VARCHAR(120) NOT NULL DEFAULT 'engenharia_geral',
  channel ENUM('inbound_content', 'outbound_sales', 'paid_ads', 'event_conference', 'referral') NOT NULL DEFAULT 'inbound_content',
  status ENUM('new', 'contacted', 'qualified', 'trialing', 'won', 'lost') NOT NULL DEFAULT 'new',
  organization_id BIGINT UNSIGNED NULL,
  estimated_mrr_brl DECIMAL(10,2) NULL,
  first_touch_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  won_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_lead_status (status),
  KEY idx_lead_org (organization_id),
  CONSTRAINT fk_lead_org FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Qualificação padronizada (formulário de prospecção B2B)
ALTER TABLE acquisition_leads
  ADD COLUMN IF NOT EXISTS contact_name VARCHAR(160) NULL,
  ADD COLUMN IF NOT EXISTS contact_email VARCHAR(190) NULL,
  ADD COLUMN IF NOT EXISTS project_need TEXT NULL,
  ADD COLUMN IF NOT EXISTS project_type VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS estimated_budget_brl DECIMAL(12,2) NULL,
  ADD COLUMN IF NOT EXISTS created_by_user_id VARCHAR(64) NULL,
  ADD COLUMN IF NOT EXISTS created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD KEY IF NOT EXISTS idx_lead_created_at (created_at);
