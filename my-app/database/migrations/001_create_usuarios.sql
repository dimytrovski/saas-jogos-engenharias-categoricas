CREATE TABLE IF NOT EXISTS usuarios (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nome_completo VARCHAR(150) NOT NULL,
  nickname VARCHAR(50) NOT NULL,
  email VARCHAR(180) NOT NULL,
  senha_hash VARCHAR(255) NOT NULL,
  cpf VARCHAR(11) NOT NULL,
  telefone_whatsapp VARCHAR(20) NOT NULL,
  data_nascimento DATE NOT NULL,
  plataforma_principal ENUM('PC', 'PS5', 'XBOX_SERIES', 'CLOUD_GAMING')
    NOT NULL DEFAULT 'CLOUD_GAMING',
  posicao_preferida ENUM('GOL', 'ZAG', 'LAT', 'VOL', 'MEI', 'ATA', 'FLEX')
    NOT NULL DEFAULT 'FLEX',
  chave_pix VARCHAR(150) NULL,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_nickname (nickname),
  UNIQUE KEY uq_usuarios_email (email),
  UNIQUE KEY uq_usuarios_cpf (cpf),
  INDEX idx_usuarios_plataforma (plataforma_principal),
  INDEX idx_usuarios_posicao (posicao_preferida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
