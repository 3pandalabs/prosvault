# ProsVault — repo conventions

A two-sided **local-services lead marketplace** (a Thumbtack analog for India + USA). Customers post a job request; matching pros see it as a *lead*, unlock it to reveal the customer's contact, and send a quote; the customer picks a pro and pays them **directly, off-platform**. ProsVault's sibling apps at 3PandaLabs are BorrowVault, TransitVault, RsvpVault, SiteVault, AdVault — this repo follows their shared infra conventions. Full design: `infra/blueprint.md`; dual-country details: `infra/regional-support.md`; API contract: `api/ROUTES.md` (change the contract first, then the code).

## Naming

**ProsVault** everywhere. Every identifier is lowercase `prosvault`: repo, database, `prosvault_app` role, R2 bucket (`prosvault-media`), Coolify app (`prosvault-api`), and the `/metrics` app key.

Hostnames, **all under one first label** (Cloudflare's per-app cert depends on it):
`prosvault.3pandalabs.com` (web) · `api.prosvault.3pandalabs.com` (proxied) · `api-internal.prosvault.3pandalabs.com` (DNS-only, for Worker → API).

## Layout

`api/` (Fastify 5 + Drizzle + Zod + JWT, Postgres) · `web/` (Next.js 16 on Cloudflare Workers via OpenNext) · `app/` (Expo) · `infra/` (runbooks + design). No Temporal worker.

## Money & monetization

- All money is **integer minor units** (`*_minor` bigint — paise for INR, cents for USD, both 1/100). No floats. Region resolves currency/symbol/locale from `country` via `lib/region.ts`.
- **Customer to pro only, and free for now.** Pros can be individuals or companies. No lead fees, no cut, no guarantee, no paid background checks. A "verified" badge means an ID check, so copy must never imply a background check.
- The **service payment (customer → pro) never involves ProsVault**: the two agree how to pay and settle directly. We do **not** collect, store or show anyone's UPI / Zelle / Venmo / Cash App / PayPal details. `pro_profiles.pay_upi_vpa|pay_rail|pay_handle` are unused leftovers (nothing reads or writes them); the API returns those keys as `null` and ignores them on input for older app builds.
- Pros are monetized by a **prepaid lead-credit wallet** (`pro_profiles.wallet_balance_minor` + append-only `wallet_entries`, moved together via `lib/wallet.ts`). This is the ONE place the platform would hold stored value, and it is **off by default**: `PAYMENTS_ENABLED=false` means unlocking a lead is free (`charge_minor = 0`) and top-ups return `PAYMENTS_DISABLED`, referral credits are not granted, and web/mobile hide wallet features (`paymentsEnabled` on `GET /me`, `/leads/mine`, `/wallet`, `/me/referral`).
- Turning real money on = implement a gateway behind `payments/provider.ts` (Razorpay for IN UPI, Stripe for US) + set `PAYMENTS_ENABLED=true`. Do not import a gateway SDK anywhere else.

## Invariants (don't weaken these)

- A pro never sees a customer's contact until the lead is **unlocked**; unlock is the only place a lead charge happens, and it is idempotent (re-unlocking never re-charges).
- `wallet_entries` is append-only and its `balance_after_minor` is never negative; every balance change goes through `applyWalletDelta` inside a transaction that locks the pro row `FOR UPDATE`.
- One job request fans out to at most `MAX_LEADS_PER_REQUEST` pros (`lib/matching.ts`). A **direct-contact** request (`POST /requests` with `targetProId`, B1) creates its own new request with a single targeted lead — it bypasses the matcher but stays within this cap (one lead).
- At most one live quote per (request, pro) (`quotes_one_active` partial unique index).
- 404 (not 403) for anything outside the caller's ownership (someone else's request/lead/quote).
- A **block** (`user_blocks`, `lib/blocks.ts`) works both ways and is enforced in the API: any new way for two users to reach each other must check it. Every new kind of user content needs a report target (`routes/reports.ts`).
- Account deletion erases what `lib/closeAccount.ts` says. A new column or file holding personal data must be added there, and to `/delete-account` and `android/PLAY_LISTING.md` (data safety).

## Conventions copied from the org checklist

- Migrations are idempotent and run at container start (`node dist/db/migrate.js`). Don't set `MIGRATION_DATABASE_URL` (ownership 42501 gotcha).
- `GET /metrics` uses a shared bearer token, and `METRICS_TOKEN` is optional (503 when unset).
- `web/.env.production` is committed with the `NEXT_PUBLIC_*` values. Use `next build --webpack`. No `proxy.ts`/middleware.
- `robots.ts` + `sitemap.ts`; `noindex` on authed routes.
- Dockerfiles use `node:22-alpine`.
- Mail is fail-soft (SMTP via Gmail app password, org gateway fallback); no user action fails because an email didn't send.

## New user alert

`POST /auth/signup` emails **"ProsVault New user"** to `NEW_USER_ALERT_EMAIL` (default `3pandas@3pandalabs.com`; `off` disables), fire-and-forget (`lib/newUserAlert.ts`). Only real self-serve sign-ups alert — not `db/seed.ts`.

## Git flow

Never commit directly to `main`: branch → PR → merge, committing as `3pandalabs-admin`. Stage files explicitly; never `git add -A`. Push/merge/deploy happen only from the main thread, never delegated to a subagent.
