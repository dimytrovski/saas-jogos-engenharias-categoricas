# Roteiro de Deploy em Nuvem — SaaS de Transmissões ao Vivo

## 1. Ambiente e Infraestrutura
- [ ] Construir/publicar a imagem `my-app/Dockerfile` em um registry, definir `APP_IMAGE` e aplicar `deploy/docker-compose.yml` via Docker Swarm (`docker stack deploy`); `deploy.replicas` não escala com `docker compose up`.
- [ ] Marcar os nós de aplicação com `synstrom=true` e definir a etiqueta de zona (`zone`) em pelo menos dois nós elegíveis para distribuir as réplicas.
- [ ] Configurar balanceamento e HTTPS obrigatório (TLS 1.2+) no ingress.
- [ ] Usar banco e Redis gerenciados com redundância, backups automáticos, failover e acesso por rede privada; quatro réplicas da aplicação não tornam os dados altamente disponíveis.
- [ ] Evitar manter o diretório de produção em pastas sincronizadas com nuvem pessoal (como OneDrive).

## 2. Variáveis de Ambiente em Produção
- [ ] `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` e `REDIS_URL` configurados para serviços redundantes.
- [ ] Root Directory da Vercel definido como `my-app`; o comando de build usa Webpack.
- [ ] `MERCADO_PAGO_ACCESS_TOKEN` e `FIREBASE_PROJECT_ID=clube-elite-fc` definidos para as rotas Pix.
- [ ] `MERCADOPAGO_WEBHOOK_SECRET` e `MERCADO_PAGO_INVOICE_WEBHOOK_URL` definidos; a URL de invoice deve ser HTTPS e terminar em `/api/payments/webhook`.
- [ ] `NEXT_PUBLIC_GA_MEASUREMENT_ID`, `GA4_API_SECRET` e `GA4_USER_ID_HMAC_SECRET` configurados para o GA4; os dois segredos ficam apenas no gerenciador de segredos.
- [ ] Identidade de runtime da Vercel configurada via ADC/Workload Identity Federation com `roles/datastore.user` no projeto Firestore; nenhuma regra pública de escrita.
- [ ] Documentos `billing_invoices/{invoiceId}` têm `userId` numérico, `amountBRL` em BRL, `payerEmail` e `status` (`pending`/`paid`); o ID da invoice é a referência externa e o valor é conferido com o pagamento.
- [ ] `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` e `MERCADOPAGO_WEBHOOK_URL` configurados com valores de produção; a URL pública HTTPS deve terminar em `/api/scale/webhooks/gateway`.
- [ ] `STREAM_TOKEN_SECRET` e `HLS_BASE_URL` apontando para o servidor de *streaming* / CDN de produção.
- [ ] Chaves e *webhook secrets* do *gateway* de pagamento (`Stripe` / `Mercado Pago`) configurados.

## 3. Base de Dados e Segurança
- [ ] Aplicar todas as migrações SQL pendentes (incluindo `023_mercadopago_payment_events.sql`).
- [ ] Confirmar que `organizations`, `live_access_passes`, `live_revenue_splits`, `webhook_deliveries` e `audit_logs` estão íntegros.
- [ ] Validar assinatura oficial do Mercado Pago, confirmação consultada na API, valor/moeda e idempotência persistente antes de ativar passes.

## 4. Validação Pós-Deploy
- [ ] Rodar `npm run build` e `npm run start` no ambiente de destino.
- [ ] Testar checkout real de passe (`/api/scale/payments/mercadopago/checkout-pass`) e ativação somente após pagamento aprovado pelo Mercado Pago (`/api/scale/webhooks/gateway`).
- [ ] Em ambiente de teste do Mercado Pago, validar assinatura do webhook de invoice, invoice inexistente, divergência de valor/moeda e reenvio do mesmo evento antes de liberar cobranças reais.
- [ ] Não habilitar cobrança recorrente de planos: o endpoint legado `/api/scale/checkout` está bloqueado até existir um fluxo de assinatura confirmado pelo provedor, incluindo cancelamentos e reembolsos.
- [ ] Monitorizar `audit_logs` e *logs* de erro durante a primeira transmissão ao vivo.
