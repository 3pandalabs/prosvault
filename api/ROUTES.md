# ProsVault API contract

Base: `https://api.prosvault.3pandalabs.com`. Auth: `Authorization: Bearer <accessToken>` (15-min JWT). Errors: `{ "error": "<message>", "code": "<CODE>" }`. Money fields are integer minor units (paise/cents). Change this file first, then the code.

## Auth (`routes/auth.ts`)
- `POST /auth/signup` `{ email, password(≥10), displayName, phone(+91/+1 E.164), country(IN|US), turnstileToken? }` → `201 { accessToken, refreshToken, user }`. Taken email → `409 registration_failed` (no enumeration).
- `POST /auth/login` `{ email, password }` → `{ accessToken, refreshToken, user }`.
- `POST /auth/refresh` `{ refreshToken }` → rotates, new pair.
- `POST /auth/logout` (auth) `{ refreshToken }` → 204.
- `POST /auth/password-reset/request` `{ email }` → 204 (always). `POST /auth/password-reset/confirm` `{ token, password }` → 204.
- `POST /auth/verify-email` `{ token }` → `{ emailVerified }`. `POST /auth/verify-email/resend` (auth) → 204.

## Me (`routes/users.ts`)
- `GET /me` (auth) → `{ user, pro: {id,status}|null }`.
- `PATCH /me` (auth) `{ displayName?, phone?, timezone? }` → `{ user }`.

## Categories (`routes/categories.ts`)
- `GET /categories` (public) → `{ categories: [{ id, slug, name, groupKey, sortOrder }] }`.

## Pros (`routes/pros.ts`)
- `POST /pros` (auth, email-verified) `{ businessName, bio?, city, serviceAreas[], categoryIds[], payUpiVpa?|payRail?+payHandle?, baseLat?, baseLng?, serviceRadiusKm? }` → `201 { pro }` (owner view). One per user (409 `pro_profile_exists`).
- `GET /pros/me` (auth) → `{ pro }` (owner view: + payout, wallet, verification).
- `PATCH /pros/me` (auth) same fields optional (+ `status`) → `{ pro }`.
- `GET /pros?country=IN|US&category=&city=&q=&verifiedOnly=&limit=&offset=` (public) → `{ pros: [public view] }`.
- `GET /pros/:id` (public) → `{ pro, reviews[] }`.

## Requests / jobs (`routes/requests.ts`)
- `POST /requests` (auth, email-verified) `{ categoryId, title, description?, city, area?, lat?, lng?, budgetMinMinor?, budgetMaxMinor?, timing(urgent|within_week|flexible), photoKeys[], contactName, contactPhone, turnstileToken? }` → `201 { request, matchedPros }`.
- `GET /requests/mine` (auth) → `{ requests: [...+quoteCount] }`.
- `GET /requests/:id` (auth, owner) → `{ request, quotes: [...with pro summary] }`.
- `POST /requests/:id/close` (auth, owner) → `{ request }`.

## Leads (pro side) (`routes/leads.ts`)
- `GET /leads/mine?status=` (auth=pro) → `{ leads[], paymentsEnabled, walletBalanceMinor }`. Contact null until unlocked.
- `POST /leads/:id/unlock` (auth=pro) → `{ lead, contact, request }`. Charges wallet only if `PAYMENTS_ENABLED` (else free). Idempotent. `402 insufficient_credits` / `409 lead_not_available|request_not_open`.
- `POST /leads/:id/pass` (auth=pro) → `{ lead }`.

## Quotes (`routes/quotes.ts`)
- `POST /requests/:id/quote` (auth=pro, lead unlocked) `{ priceMinMinor, priceMaxMinor?, message? }` → `201 { quote }`. `409 unlock_lead_first|already_quoted|request_not_open`.
- `GET /quotes/mine` (auth=pro) → `{ quotes: [...+requestTitle,requestStatus] }`.
- `POST /quotes/:id/withdraw` (auth=pro) → `{ quote }`.
- `POST /quotes/:id/accept` (auth=customer, owns request) → `{ quote }`; request → `matched`, hires the pro.
- `POST /quotes/:id/decline` (auth=customer) → `{ quote }`.

## Reviews (`routes/reviews.ts`)
- `POST /requests/:id/review` (auth=customer, request matched) `{ stars(1-5), comment? }` → `201 { review }`; request → `closed`, pro reputation recomputed.
- `POST /reviews/:id/reply` (auth=pro owner) `{ reply }` → `{ review }`.

## Wallet (`routes/wallet.ts`)
- `GET /wallet` (auth=pro) → `{ balanceMinor, currency, paymentsEnabled, minTopupMinor, entries[] }`.
- `POST /wallet/topup` (auth=pro) `{ amountMinor }` → `{ intent }`. Returns `409 payments_disabled` until a gateway is wired.

## Misc
- `GET /health` → `{ ok, commit, startedAt }`.
- `POST /contact` `{ name, email, message }` → `202 { ok }` (relays to ops).
- `GET /metrics` (bearer `METRICS_TOKEN`; 503 if unset) → `{ app, ok, commit, counts }`.
