# ProsVault

A local-services **lead marketplace** for India + USA (a Thumbtack analog). Customers post job requests; service pros get matched leads, unlock them, and quote; the customer hires one and pays them directly. 3PandaLabs app.

- `api/` — Fastify 5 + Drizzle + Postgres (deploys on Coolify)
- `web/` — Next.js 16 on Cloudflare Workers (OpenNext)
- `infra/` — design + runbooks (`blueprint.md`, `regional-support.md`, `README.md`)

Conventions: see `CLAUDE.md`. API contract: `api/ROUTES.md`.

Monetization is a prepaid pro lead-credit wallet, **off by default** (`PAYMENTS_ENABLED=false`) — the MVP is a free marketplace. See `infra/regional-support.md`.
