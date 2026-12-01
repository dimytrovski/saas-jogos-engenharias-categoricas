# Ingestão automatizada de leads e custos (webhooks)

Endpoints dedicados para integração com ferramentas de tráfego e CRM.
Toda gravação é idempotente, validada no servidor e feita via prepared statements.

## Endpoints

| Endpoint | Método | Função |
|---|---|---|
| `POST /api/ingest/lead` | POST | Registra um lead qualificado |
| `POST /api/ingest/cost` | POST | Registra um custo de aquisição |

## Autenticação (uma das duas)

1. **Token de ingestão** — gere 64 hex aleatórios, salve o SHA-256 em `ingest_tokens.token_hash`:
   ```sql
   INSERT INTO ingest_tokens (token_hash, label, scope)
   VALUES (SHA2('<token>', 256), 'crm-pipedrive', 'all');
   ```
   Envie: `Authorization: Bearer <token>`.

2. **Assinatura HMAC** — envie `x-ingest-signature: sha256=<hex>` onde
   `<hex> = HMAC-SHA256(corpo cru, INGEST_WEBHOOK_SECRET)`.

**Sem fallbacks:** `INGEST_WEBHOOK_SECRET` é obrigatório (≥ 32 bytes) por variável
de ambiente; requisições sem autenticação válida recebem 401.

## Payload de lead (`/api/ingest/lead`)

```json
{
  "source": "meta_ads",
  "externalId": "lead-9812374",
  "companyName": "Construtora Horizonte Ltda.",
  "contactName": "Maria Souza",
  "contactEmail": "maria@horizonte.com.br",
  "segment": "estrutural_construcao",
  "channel": "paid_ads",
  "projectType": "diagnostico_tecnico",
  "projectNeed": "Diagnóstico de eficiência energética em 8 obras ativas.",
  "estimatedBudgetBRL": 45000,
  "estimatedMrrBRL": 900
}
```

`source` aceita: `meta_ads`, `google_ads`, `linkedin`, `crm_hubspot`, `crm_pipedrive`, `custom`.
Repetições do mesmo `(source, externalId)` retornam `200 {"duplicate": true}`.

## Payload de custo (`/api/ingest/cost`)

```json
{
  "source": "google_ads",
  "externalId": "gads-2026-11-30-c1",
  "channel": "paid_ads",
  "amountBRL": 1250.5,
  "costDate": "2026-11-30",
  "campaignName": "Consultoria Engenharia - Search",
  "notes": "Custo diário consolidado"
}
```

## Rate limit

30 requisições por minuto por IP. Acima disso → `429`.

## Segurança

- Prepared statements em 100% das escritas (sem concatenação SQL).
- Validação estrita no servidor (mesmas regras do formulário).
- Tokens armazenados apenas como SHA-256 (nunca em texto puro), revogáveis com `is_active = 0`.
- Comparação de assinatura em tempo constante (`crypto.timingSafeEqual`).
- Nenhum dado sensível em logs (apenas `errorName`).
