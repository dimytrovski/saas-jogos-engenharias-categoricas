# Arquitetura do SynStrom — Monolito Modular Multi-Tenant

## Visão Geral
Para construir o **SynStrom** em um nível resiliente, escalável e pronto para clientes **Enterprise**, a base recomendada é um **monólito modular multi-tenant** com isolamento de dados por `tenant_id` (banco compartilhado com políticas rigorosas / RLS quando aplicável) e estrutura de diretórios orientada a domínios (`DDD` simplificado).

## 1. Arquitetura de Sistema e Multi-Tenancy
- **Banco Compartilhado + Isolamento por Tenant (`tenant_id` / RLS):** Menor custo operacional, migrações centralizadas e manutenção ágil no estágio atual e crescimento até dezenas de milhares de clientes/criadores. Exige validação rigorosa de `tenant_id` em todas as consultas e políticas de segurança.
- **Schema por Tenant:** Isolamento lógico com manutenção e migrações mais lentas em larga escala.
- **Banco por Tenant:** Isolamento físico dedicado e maior custo; indicado como opção *Enterprise* específica.
- **Autenticação e Autorização:** Separar **Identidade** (usuário) de **Contexto Ativo** (tenant/organização/estúdio), com **RBAC** e preparação para **SSO/SAML**.
- **Processamento Assíncrono:** Delegar webhooks, pagamentos/licenças, métricas pesadas e notificações para filas com *retry* e *Dead Letter Queue (DLQ)*.

## 2. Estrutura de Diretórios
- `src/core/`: Infraestrutura global (banco de dados, filas, logger estruturado, erros base).
- `src/shared/`: Utilitários puros, tipos compartilhados e componentes visuais/SVG base.
- `src/modules/<dominio>/`: `auth`, `tenants`, `billing`, `licensing`, `contest` e `telemetry`, cada um dividido em `api`, `domain`, `services` e `jobs`.
- `src/app/`: Rotas, páginas, APIs e middlewares globais (contexto do tenant, rate limit, observabilidade).

## 3. Billing, Observabilidade e Segurança
- **Billing Orientado a Eventos:** Estados de assinatura e licenças sincronizados via webhooks com *Feature Flags* por plano.
- **Observabilidade:** Logs estruturados em JSON com `tenant_id`, `user_id` e `request_id`.
- **Segurança:** *Rate limiting* por tenant, *Audit Logs* para ações críticas e criptografia em trânsito (TLS) e em repouso.

## Próximos Passos Práticos
1. Garantir `tenant_id` obrigatório e indexado nas tabelas de negócio.
2. Automatizar no CI/CD testes que impeçam vazamento de dados entre `Tenant A` e `Tenant B`.
