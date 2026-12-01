# Production deployment and authentication

## Runtime and build

- Use Node.js 22.x locally, in CI, on Render, and in the Docker build/runtime stages.
- Run `npm ci`, `npm run typecheck`, `npm run audit:production`, and `npm run build`.
- The build command runs the security audit before Next.js. The standalone Docker image copies only the generated server and static assets.
- The Docker context and Git ignore rules exclude `.env*`, `certificates/`, and private-key/certificate extensions. Never add a real `.env` or service-account JSON file to the repository.
- Do not publish automatically. Vercel Git deployments must be disabled in its project settings; the Render Blueprint has `autoDeploy: false`.

## Platform setup

### Vercel

Set the project Root Directory to `my-app`. The `vercel.json` file selects Next.js and uses `npm ci` / `npm run build`. Add production values through the Vercel Environment Variables interface, not the repository. Do not trigger a production deployment until the audit gate passes.

### Render

Use the Blueprint at `my-app/render.yaml` and keep the service Root Directory as `my-app`. The Blueprint disables automatic deploys and uses the paid Starter plan. Provision MySQL/MariaDB and Redis separately; the Blueprint does not create data services.

### Docker / Swarm

Build `Dockerfile` from `my-app` and provide runtime variables through the orchestrator's protected secret/environment mechanism. Do not pass service-account key files into the image or build context.

## Environment variables

Provide these values through the platform's protected environment/secret manager:

- Database: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`; `MYSQL_*` aliases are accepted only by the digest pool.
- Sessions/passwords: `AUTH_JWT_SECRET` and `AUTH_PASSWORD_PEPPER` (at least 32 bytes each).
- Firebase Admin: `FIREBASE_SERVICE_ACCOUNT_JSON`, containing the service-account JSON as a protected secret. The `NEXT_PUBLIC_FIREBASE_*` values are public Firebase Web App identifiers, not private credentials; set them in the platform so the browser can obtain ID tokens.
- Payments: `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `MERCADOPAGO_WEBHOOK_URL`, and `CHECKOUT_WEBHOOK_SECRET`.
- Outbound/internal webhooks: `WEBHOOK_SIGNING_SECRET` (at least 32 bytes).
- AI and streaming: `GEMINI_API_KEY`, `STREAM_TOKEN_SECRET`, and `HLS_BASE_URL`.

`.env.example` contains placeholders only. Do not copy it unchanged into production or place service-account keys in client-side `NEXT_PUBLIC_*` variables.

## Authentication routes

| Route | Access and state |
|---|---|
| `POST /api/auth/login` | Public login endpoint; verifies MySQL credentials and sets an HttpOnly session cookie. When Firebase Web variables are configured, the client exchanges the session for a Firebase ID token. |
| `POST /api/auth/firebase-token` | Requires an active MySQL session; mints a Firebase custom token with the numeric MySQL user ID as UID. Response is `no-store`. |
| `GET /api/auth/session` | Validates the session cookie and active database user. |
| `POST /api/auth/logout` | Clears the HttpOnly session cookie. The client also signs out of Firebase. |
| `POST /api/usuarios` | Public registration endpoint; creates a password hash, but does not authenticate the new account. |
| Protected API handlers using `getCurrentAuthenticatedUser` | Accept a Firebase `Authorization: Bearer <ID token>` and verify it through Firebase Admin with revocation checking; the UID must map to an active numeric MySQL user. The existing HttpOnly cookie remains a compatibility path. |
| `/api/auth/oauth-links` and `/api/auth/oauth-links/callback` | **Not approved for production yet:** the current handlers derive tenant/user/role from caller-controlled headers and the link store is in-memory. Do not expose these routes until they use verified session context and persistent storage. |

## Payment and webhook route map

| Route | Purpose and security boundary |
|---|---|
| `POST /api/scale/payments/mercadopago/checkout-pass` | Requires an authenticated organization owner; persists a pending pass before creating the Mercado Pago preference. |
| `POST /api/scale/payments/mercadopago/create` | Requires an authenticated organization owner. Legacy preference endpoint; use `checkout-pass` for persistent pass fulfillment. |
| `POST /api/scale/webhooks/gateway` | Mercado Pago callback; verifies the provider HMAC, fetches the payment from Mercado Pago, checks approval/BRL/amount/pass, and persists payment-event idempotency before activation. It intentionally does not require user login. |
| `POST /api/scale/checkout` | Disabled; returns `409` until provider-confirmed subscription handling exists. |
| `GET/POST /api/scale/webhooks` | Requires an authenticated organization owner; reads/writes only that tenant's endpoint/delivery records. Outbound targets must use HTTPS and cannot use local/private IP literals; deliveries are HMAC-signed. |
| `POST /api/scale/webhooks/inbound` | Machine-to-machine callback; requires `WEBHOOK_SIGNING_SECRET`, a valid HMAC, and an event ID. Idempotency state is stored in MySQL under a named lock. |
| `POST /api/webhooks/payment` | Local simulation only; returns `404` in production and requires `CHECKOUT_WEBHOOK_SECRET` outside production. It does not represent a payment gateway. |
| `POST /api/scale/webhooks/activate` | **Not approved for production yet:** legacy activation route still accepts a generic shared-secret event and can mutate payment state without provider-side payment confirmation. Do not expose it. |

## Release blockers

- Two legacy paths remain unaudited because edits were not approved: the OAuth link handlers and `/api/scale/webhooks/activate`. The production audit gate must not be bypassed.
- `lib/db.ts` still has local connection defaults; update it to require protected database environment values before release.
- Four high-severity dependency advisories were reported after adding the Firebase client SDK. Review `npm audit` and upgrade deliberately; no automatic broad fix was applied.
- The local production build was not verified: the first attempt failed on a stale Turbopack persistence cache. TypeScript validation passed; run the build under Node 22 after resolving the blockers.
