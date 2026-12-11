# Turning on wallet top-ups (Razorpay IN · Stripe US · GST)

ProsVault's only custodial money flow is a pro topping up their prepaid
lead-credit wallet. It is **off by default** and ships fully built but inert:
`PAYMENTS_ENABLED=false` and the gateway keys unset. The service payment
(customer → pro) stays no-custody always (`lib/paymentRail.ts`) and is unaffected
by any of this.

## What's already built

- **Seam** (`api/src/payments/provider.ts`): `topupProvider(country)` returns the
  Razorpay provider for IN, Stripe for US, or a `disabled` provider that throws
  `PAYMENTS_DISABLED`. All gateway HTTP (plain `fetch`, no SDKs) lives in this one
  file. IN uses the Razorpay **Orders API**; US uses a Stripe **Checkout Session**.
- **GST** (`api/src/payments/gst.ts`): integer `computeGst`, financial-year calc
  (IN April–March, IST), and sequential invoice-number formatting
  (`PV/<FY>/NNNNNN`). A top-up is one taxable supply: the pro pays `amount + GST`
  and is credited `amount` of lead credits. US top-ups carry GST 0.
- **Schema**: `wallet_topups` (pending→paid, per-topup GST breakdown + invoice
  number) and `invoice_counters` (gap-free per-FY sequence). Migration
  `drizzle/0001_slow_famine.sql` (idempotent, runs at container start).
- **Routes**: `POST /wallet/topup` creates a pending row + gateway intent;
  `POST /webhooks/razorpay` and `POST /webhooks/stripe` verify the HMAC signature
  over the raw body and credit the wallet **idempotently** (replay-safe, guarded
  on `wallet_topups.status`); `GET /wallet/invoices` lists paid top-ups.
- **Crediting** (`api/src/lib/topups.ts`): one transaction locks the topup row,
  assigns the next invoice number, marks it paid, and calls
  `applyWalletDelta(kind="topup")` — the same audited ledger path as everything else.
- **Web** (`web/src/app/wallet/page.tsx` + `web/src/lib/paymentsApi.ts`): amount
  entry with live amount/GST/total preview, Razorpay Checkout (IN) / Stripe
  redirect (US), and an invoices table. Shows the "leads are free" message while off.

## Enablement checklist (all must be done before flipping the switch)

1. **Razorpay account (IN)**: sign up at razorpay.com, complete KYC/activation.
   Generate API keys (Settings → API Keys): note the **Key Id** (`rzp_live_…`) and
   **Key Secret**. Create a **webhook** (Settings → Webhooks) pointing at
   `https://api.prosvault.3pandalabs.com/webhooks/razorpay`, subscribe to
   `payment.captured` (and optionally `order.paid`), and set a **webhook secret**.
2. **Stripe account (US)**: sign up at stripe.com, activate. Get the **Secret key**
   (`sk_live_…`, Developers → API keys). Add a **webhook endpoint** at
   `https://api.prosvault.3pandalabs.com/webhooks/stripe` subscribed to
   `checkout.session.completed`; copy its **signing secret** (`whsec_…`).
3. **GST registration (IN)**: complete the platform's GST registration and get the
   **GSTIN**. Confirm the SAC/rate for the online-marketplace service (default
   assumed 18% = `GST_RATE_BPS=1800`). Have a tax advisor confirm the invoice
   format and that lead-credit sales are correctly treated.
4. **API env (Coolify, `prosvault-api`)** — set:
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - `GST_NUMBER` (the GSTIN), `GST_RATE_BPS` (default 1800), and optionally
     `GST_LEGAL_NAME` / `GST_ADDRESS` for invoice headers.
5. **Web env (`web/.env.production`)**: set `NEXT_PUBLIC_RAZORPAY_KEY_ID` to the
   public Razorpay key id (`rzp_live_…`), then redeploy the web
   (`cd web && npm run cf:deploy`). Stripe needs nothing on the web (redirect flow).
6. **Flip the master switch**: set `PAYMENTS_ENABLED=true` on the API (Coolify) and
   redeploy. Until this is `true`, `topupProvider()` returns the disabled provider
   and `POST /wallet/topup` returns `409 payments_disabled`, regardless of keys.

Note: keys for only one region still work — the other country's top-ups just stay
disabled (`topupProvider` returns the disabled provider when that region's keys
are missing). So IN can go live before US or vice-versa.

## Verifying after enablement

- `POST /wallet/topup` (as a pro) returns a `provider` + the Razorpay order /
  Stripe checkout URL and a non-zero `gstMinor` for IN.
- Complete a real payment; the gateway calls the webhook, which must return `200`.
  The wallet balance increases by `amountMinor` and `GET /wallet/invoices` shows a
  sequential invoice number. Re-delivering the same webhook must NOT double-credit.
- Confirm signature rejection: a webhook POST with a bad/missing signature returns
  `400 invalid_signature` and does not credit.
