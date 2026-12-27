# ProsVault — blueprint

## What it is

A local-services **lead marketplace** for India and the USA, modelled on Thumbtack / Sulekha / Justdial. Two sides:

- **Customers** post a *job request* ("need a plumber in Koramangala this week"). Free, no account barrier beyond signup + email verify.
- **Pros** (service professionals) create a pro profile, pick the categories and areas they serve, and receive matching requests as *leads*. They unlock a lead to see the customer's contact and then send a quote.

The customer reviews quotes, picks a pro, and **pays the pro directly**, however the two agree. ProsVault is a listing/intermediary: it never takes the service money and does not collect or show payment details.

## Why it works in India

The pay-to-see-leads model is already established in India by Sulekha and Justdial, and sits alongside (not against) Urban Company's managed model. The deliberate India adaptation is monetization: instead of auto-charging pros' cards (which hits RBI's e-mandate/off-session rules), pros hold a **prepaid credit wallet** topped up by UPI. That is off until `PAYMENTS_ENABLED` — the MVP is a free marketplace to build liquidity first.

## Core flow

1. Customer `POST /requests` → row in `service_requests`, fanned out to matching pros as `leads` (`lib/matching.ts`: same country + category + area/city, capped).
2. Pro `GET /leads/mine` sees teasers (no contact). `POST /leads/:id/unlock` reveals contact — free now, wallet-charged when payments are on.
3. Pro `POST /requests/:id/quote` (requires an unlocked lead) → `quotes` row.
4. Customer `GET /requests/:id` sees all quotes; `POST /quotes/:id/accept` hires one → request `matched`, `hired_pro_id` set.
5. After the job, customer `POST /requests/:id/review` → request `closed`, pro reputation recomputed.

## Launch categories

Two groups seeded by `db/seed.ts`: **home services** (plumbing, electrical, cleaning, painting, carpentry, pest control, appliance/AC repair, renovation, gardening) and **professional / misc** (accounting/CA, legal, web/app dev, design, marketing, content, consulting, packers & movers, photography, IT support).

## Data model (see api/src/db/schema.ts)

`users` (auth + country) · `pro_profiles` (+ `pro_categories` M2M, + wallet balance) · `categories` · `service_requests` → `leads` → `quotes` · `wallet_entries` (append-only ledger) · `conversations`/`messages` (chat, scaffolded) · `reviews` · `reports`.

## Deployment

- **API**: Docker on Coolify (`prosvault-api`), `node:22-alpine`, migrate-on-start, Postgres on the shared `3pandalabs-postgres` as role `prosvault_app`. Port 8080. R2 bucket `prosvault-media`.
- **Web**: Next.js 16 → Cloudflare Worker via OpenNext (`npm run cf:deploy`), custom domain `prosvault.3pandalabs.com`.

## Deferred / not built yet

- Expo mobile app. Real-time chat UI (schema exists). Payment gateway (seam exists). KYC verification flow (fields exist, no upload/review UI). Geo-radius matching (columns exist; matching is city/area for now). Lifetime-stats rollup table.
