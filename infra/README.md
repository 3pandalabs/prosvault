# ProsVault — infra runbook

## Resources (to provision)

| Resource | Identifier |
|---|---|
| Git | `github.com/3pandalabs/prosvault` |
| DB | `prosvault` on shared `3pandalabs-postgres`, role `prosvault_app` (owns the DB) |
| API (Coolify) | `prosvault-api` (Docker, public repo build), port 8080 |
| R2 bucket | `prosvault-media` (prefixes `portfolio/`, `jobs/`, `kyc/`) + CORS `infra/r2-cors.json` |
| Web (Cloudflare) | Worker on `prosvault.3pandalabs.com` (OpenNext) |
| Hostnames | `prosvault.3pandalabs.com`, `api.prosvault.3pandalabs.com` (proxied), `api-internal.prosvault.3pandalabs.com` (DNS-only) |

## Local dev

```
cd api
cp .env.example .env            # fill JWT_SECRET (openssl rand -hex 32), R2_* if testing uploads
docker compose -f docker-compose.dev.yml up -d   # Postgres on :5435
npm install
npm run db:migrate              # apply drizzle/ migrations
npm run seed                    # seed categories (idempotent)
npm run dev                     # API on :8080
```

Smoke: `curl localhost:8080/health` → `{ ok: true, ... }`; `curl localhost:8080/categories`.

## Deploy

- **API**: push to `main`; in Coolify **Redeploy** `prosvault-api` (auto-deploy likely off, like the sibling apps — verify the running commit via `GET /health` → `commit`). Migrations run on container start. Set env in Coolify: `DATABASE_URL`, `JWT_SECRET`, `WEB_ORIGIN`, `R2_*`, optionally `TURNSTILE_SECRET`, `SMTP_*`, `METRICS_TOKEN`, `INTERNAL_SHARED_SECRET`, `ADMIN_EMAILS` (comma-separated emails that auto-promote to platform admin on next login — the no-DB-surgery way to grant the `/admin` surface). Leave `PAYMENTS_ENABLED` unset (free marketplace) until a gateway is wired.
- **Web**: `cd web && npm run cf:deploy`. Heed the `.env.local` prod-build hazard (a dev `.env.local` overrides `.env.production` in the Next build — check the "Environments:" line and verify a real browser flow, not just curl).

## Monetization switch

`PAYMENTS_ENABLED=false` (default) → free: leads unlock at no charge, `/wallet/topup` returns `payments_disabled`. To enable: implement Razorpay (IN) / Stripe (US) in `api/src/payments/provider.ts`, wire their webhooks to `applyWalletDelta`, add GST invoicing for IN, then set `PAYMENTS_ENABLED=true`.
