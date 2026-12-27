# ProsVault — dual-country support (IN + US)

Region is a property of the **user** (`users.country` ∈ `IN|US`, set at signup), inherited by every job request they post (`service_requests.country`) and snapshotted onto a pro profile (`pro_profiles.country`). Nothing branches on a hard-coded `"IN"` — it all resolves from `lib/region.ts`.

## What region drives (`lib/region.ts`)

| | IN | US |
|---|---|---|
| currency / symbol | INR `₹` | USD `$` |
| locale | en-IN | en-US |
| phone | `+91` `[6-9]\d{9}` | `+1` `\d{10}` |
| default timezone | Asia/Kolkata | America/New_York |
| default lead price | ₹30 (`3000` paise) | $3 (`300` cents) |
| min wallet top-up | ₹100 | $10 |

Money is always integer minor units; the same bigint column serves both currencies. `formatMinor(minor, country)` renders it.

## Service payment (customer → pro) — outside ProsVault

The customer and pro agree how to pay and settle directly, in both countries. ProsVault does not collect, store or show UPI / Zelle / Venmo / Cash App / PayPal details and is never in the money path. (The old `pay_upi_vpa`, `pay_rail`, `pay_handle` columns still exist but nothing reads or writes them.)

## Lead-credit wallet (pro → platform) — the only custodial flow

Pros top up a prepaid credit balance and spend it unlocking leads. Held as `pro_profiles.wallet_balance_minor` with an append-only `wallet_entries` ledger. **Off by default** (`PAYMENTS_ENABLED=false`): unlock is free.

When it ships:
- **IN**: Razorpay. Top-ups via UPI collect / one-time mandate — deliberately NOT off-session card auto-charge, which collides with RBI's e-mandate rules.
- **US**: Stripe (card, with card-on-file acceptable under US rules).
- Both implement `TopupProvider` in `payments/provider.ts`, selected by country, and confirm via webhook → `applyWalletDelta(kind="topup")`. GST invoicing on the lead-fee revenue is added at that point for IN.

## Phone & terminology

Signup accepts either national format and stores E.164. User-visible copy ("pro", "job", "quote") is the same in both markets; only currency and phone format differ, all from the region config.
