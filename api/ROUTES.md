# ProsVault API contract

Base: `https://api.prosvault.3pandalabs.com`. Auth: `Authorization: Bearer <accessToken>` (15-min JWT). Errors: `{ "error": "<message>", "code": "<CODE>" }`. Money fields are integer minor units (paise/cents). Change this file first, then the code.

## Auth (`routes/auth.ts`)
- `POST /auth/signup` `{ email, password(≥10), displayName, phone(+91/+1 E.164), country(IN|US), turnstileToken?, referralCode?, acceptedTerms?(true) }` → `201 { accessToken, refreshToken, user }`. Taken email → `409 registration_failed` (no enumeration). E3: mints the new user's own `referralCode` and, if `referralCode` is a valid other user's code, records a pending referral + `users.referred_by` (both best-effort; never fail signup). `acceptedTerms` is the "18 or older, and I agree to the Terms and Community rules" checkbox; when sent, `users.terms_accepted_at` is recorded.
- `POST /auth/login` `{ email, password }` → `{ accessToken, refreshToken, user }`. `403 account_suspended` for a suspended account (only after the password is right).
- `POST /auth/refresh` `{ refreshToken }` → rotates, new pair.
- `POST /auth/logout` (auth) `{ refreshToken }` → 204.
- `POST /auth/password-reset/request` `{ email }` → 204 (always). `POST /auth/password-reset/confirm` `{ token, password }` → 204.
- `POST /auth/verify-email` `{ token }` → `{ emailVerified }`. `POST /auth/verify-email/resend` (auth) → 204.

## Me (`routes/users.ts`)
- `GET /me` (auth) → `{ user, pro: {id,status}|null, paymentsEnabled }`. Clients hide wallet / lead-credit features while `paymentsEnabled` is false.
- `GET /me/saved-pros` (auth) → `{ pros: [public view] }`. A3: the caller's saved/shortlisted pros, newest-saved first (toggle via `POST /pros/:id/save`).
- `GET /me/referral` (auth) → `{ code, link, paymentsEnabled, rewardLeads:{referrer,referred}, stats:{invited,qualified,earnedMinor}, referrals:[{id,name,status,earnedMinor,qualifiedAt,createdAt}] }`. E3: the caller's invite code (minted lazily for legacy accounts), share link, reward sizing and the people they invited. While `PAYMENTS_ENABLED=false`, `rewardLeads` is `{referrer:0,referred:0}` and no reward is granted; invites are still tracked. Once payments are on, this call also settles older owed inviter rewards for a caller who is a pro.
- `PATCH /me` (auth) `{ displayName?, phone?, timezone? }` → `{ user }`.
- `POST /me/delete` (auth) → `204`. Deletes the caller's data (`lib/closeAccount.ts`) and refuses the access token immediately. The user row stays as an anonymous tombstone (`deleted+<id>@deleted.prosvault`, so the real address can re-register). Blanked: name, phone, password, pro profile (then a 404), job text and contact, messages sent, quote messages, booking contact and notes. Removed: sessions, tokens, saved pros, blocks, availability, and every uploaded file in R2 (after the commit, fail-soft). Open jobs close, pending quotes are withdrawn, live bookings are cancelled. Kept: review stars and text (never shown with a name), quote prices, ledger rows, and safety reports.
- `POST /me/push-tokens` (auth) `{ token, platform(ios|android) }` → `204`. Registers the caller's Expo push token (`lib/push.ts`); upserts on the token and **reassigns it to the caller** (a shared device follows the current user), refreshing `lastSeenAt`. `400 invalid_push_token` if `token` isn't an `ExponentPushToken[...]`/`ExpoPushToken[...]`.
- `DELETE /me/push-tokens` (auth) `{ token }` → `204`. Unregisters a push token on sign-out; only removes one the caller owns (no-op otherwise).

## Categories (`routes/categories.ts`)
- `GET /categories` (public) → `{ categories: [{ id, slug, name, groupKey, sortOrder }] }`.

## Pros (`routes/pros.ts`)
- `POST /pros` (auth, email-verified) `{ businessName, bio?, city, serviceAreas[], categoryIds[], baseLat?, baseLng?, serviceRadiusKm? }` → `201 { pro }` (owner view). One per user (409 `pro_profile_exists`). E3: creating a pro is the referral-qualifying event — in the same tx it credits a referred-user welcome bonus + the referrer's invite bonus (and settles any referrer bonus that was deferred until the inviter had a wallet), as `bonus` wallet entries (`lib/referral.ts`). While `PAYMENTS_ENABLED=false` no credit is granted: the referral still becomes `qualified`, with zero rewards and both legs settled. **No payment details:** ProsVault does not collect them. Older app builds may still send `payUpiVpa`/`payRail`/`payHandle`; they are accepted, ignored and never stored (same on `PATCH /pros/me`).
- `GET /pros/me` (auth) → `{ pro }` (owner view: + wallet, verification). `payUpiVpa`/`payRail`/`payHandle` are always `null`, kept only for older app builds.
- `PATCH /pros/me` (auth) same fields optional (+ `status`) → `{ pro }`.
- `POST /pros/me/kyc` (auth=pro) `{ idProofKey }` (an `/uploads/presign` purpose=kyc key the caller owns) → `{ pro }`; sets `verification='pending'`, stores the key. `400 invalid_id_proof_key`, `409 already_verified`.
- `GET /pros?country=IN|US&category=&city=&q=&verifiedOnly=&limit=&offset=` (public) → `{ pros: [public view] }`. With a valid token, leaves out pros the caller blocked or was blocked by.
- `GET /pros/sitemap` (public, no auth, no PII) → `{ pros: [{ id, updatedAt }] }`. Every `status='active'` pro (newest-updated first, capped 5000); consumed by the web `sitemap.ts` to list crawlable `/pros/<id>` profiles. Declared before `/pros/:id` so the static path matches.
- `GET /pros/:id` (public) → `{ pro, reviews[] }`. `404` once the account is deleted or suspended. (Otherwise returns a pro regardless of status; the web profile page is server-rendered + noindexes paused pros.)
- `POST /pros/:id/save` (auth) → `{ saved: boolean }`. A3: toggles saving/shortlisting the pro for the caller; returns the new state. `404 pro` if no such pro.
- `GET /pros/me/auto-quote` (auth=pro) → `{ rule: { enabled, priceMinMinor, priceMaxMinor, message, categoryIds, updatedAt } | null }`. B2: the caller-pro's Instant-Match rule.
- `PUT /pros/me/auto-quote` (auth=pro) `{ enabled, priceMinMinor, priceMaxMinor?, message?, categoryIds? }` → `{ rule }`. B2: upsert (one per pro). `categoryIds` must be a subset of the pro's own categories (empty = all) else `400 category_not_offered`; `400 price_max_below_min`. When a matching lead is later created, ProsVault auto-unlocks it (free, A2) and sends this quote on the pro's behalf (`lib/autoQuote.ts`), counting as a fast response (C1).
- `DELETE /pros/me/auto-quote` (auth=pro) → `204`. B2: removes the rule.
- `GET /pros/me/availability` (auth=pro) → `{ settings: { enabled, slotMinutes, priceMinor, leadTimeHours, horizonDays, note } | null, windows: [{ weekday(0=Sun), startMinute, endMinute }] }`. B3.
- `PUT /pros/me/availability` (auth=pro) `{ enabled, slotMinutes(15–480), priceMinor?, leadTimeHours, horizonDays(1–90), note?, windows[] }` → `{ settings, windows }`. B3: upsert settings + replace all windows (times in the pro's timezone). `400 window_end_before_start`.
- `GET /pros/:id/availability` (public) → `{ enabled: false }` when not bookable, else `{ enabled: true, tz, slotMinutes, priceMinor, note, country, slots: [ISO] }`. B3: open slot instants = weekly windows − busy bookings, within lead-time/horizon, in the pro's tz.
- **Public pro view (C1 tiers)** — the pro object in `GET /pros`, `/pros/:id` (and the owner view) now includes a derived `tier` (`"top" | null`) + `responseTime: { fast, responded }`. **Top Pro** = `ratingAvg ≥ 4.8` AND `ratingCount ≥ 5` AND `respondedLeadsCount ≥ 5` AND `fastResponseCount/respondedLeadsCount ≥ 0.8`. The two counters (`pro_profiles.responded_leads_count`/`fast_response_count`) are bumped in the quote-create transaction: every quote bumps `responded`, and `fast` too if sent within `RESPONSE_SLA_HOURS` (24h) of the lead unlock. Tier is derived in `proPublicView`, not stored.

## Bookings (B3) (`routes/bookings.ts`)
- `POST /pros/:id/book` (auth) `{ categoryId, startAt(ISO), note?, contactName, contactPhone }` → `201 { booking }`. Books a slot (status `requested`). Re-validates the slot server-side (window + lead-time/horizon in the pro's tz) and rejects overlaps. Errors: `404 pro`, `cannot_book_self`, `pro_other_country`, `409 booking_disabled`, `category_not_offered`, `slot_too_soon`/`slot_too_far`/`slot_unavailable`, `409 slot_taken`.
- `GET /bookings/incoming` (auth=pro) → `{ bookings: [..., categoryName, customerName, contact{name,phone}] }`. The pro's bookings; customer contact revealed (they initiated it).
- `GET /bookings/mine` (auth) → `{ bookings: [..., categoryName, businessName, payout, payment] }`. The customer's bookings. `payout` and `payment` are always `null` (kept only for older app builds): customer and pro agree on payment between themselves, and ProsVault never shows payment details.
- `POST /bookings/:id/confirm|decline|complete` (auth=pro) → `{ booking }`. confirm/decline act on `requested`; complete on `confirmed`. `409 booking_not_actionable`; `404 pro_profile`.
- `POST /bookings/:id/cancel` (auth) → `{ booking }`. Either party, while `requested`/`confirmed`. `404 booking` if not a party.

## Uploads (R2, no-custody) (`routes/uploads.ts`)
- `POST /uploads/presign` (auth) `{ purpose: portfolio|job|kyc, contentType, ext? }` → `{ key, uploadUrl }`. Image types only (jpeg/png/webp); kyc also allows application/pdf (`400 unsupported_content_type`). Key is `<purpose>/<userId>/<uuid>.<ext>`; browser PUTs the bytes to `uploadUrl` (~5-min expiry).
- `GET /uploads/url?key=` (auth) → `{ url }` presigned GET (~10-min). Only for keys the caller is entitled to: portfolio keys are public; any other key requires the caller to own the key's `<userId>` segment (`403 not_entitled`).
- `GET /uploads/public?key=` (public, **portfolio keys only**) → `302` redirect to a freshly presigned GET (~10-min). For rendering portfolio photos on logged-out public browse/profile views via `<img src>`. Non-`portfolio/` keys are rejected (`403 not_entitled`); job/kyc keys never served here.

## Chat (`routes/chat.ts`)
- `POST /requests/:id/conversation` (auth) body `{ proId? }` → `201 { conversation }`. Starts/returns the thread between the request's customer and a pro that has an **unlocked** lead on it. Pro caller: proId resolved from their profile. Customer caller (owns request): must pass `proId`. `409 unlock_lead_first`, `404 request|pro`.
- `GET /conversations` (auth) → `{ conversations: [{ id, requestId, proId, role, requestTitle, requestStatus, counterpartyName, lastMessage: {body,seq,fromMe}|null, unreadCount, lastMessageAt, myLastReadSeq }] }`.
- `GET /conversations/:id/messages?after=<seq>` (auth, party) → `{ messages: [{ id, seq, fromMe, body, createdAt }] (ascending), myLastReadSeq, blocked, blockId }`. `404 conversation` if not a party. `blocked`: a block exists in either direction; `blockId`: the caller's own block (to lift it), else null.
- `POST /conversations/:id/messages` (auth, party) `{ body(1-2000) }` → `201 { message }`. Appends (immutable), bumps `lastMessageAt`, advances the sender's read cursor. `404` if not a party. **Notifies** the OTHER party (email + push, `lib/notify.ts`), **throttled** to at most one notification per ~15 min per (conversation, recipient) via `conversations.customer_notified_at`/`pro_notified_at`. Fire-and-forget; the sender is never notified.
- `POST /conversations/:id/read` (auth, party) `{ seq }` → `{ ok, lastReadSeq }`. Advances the caller's read cursor (monotonic).

## Safety: blocks and reports (`routes/blocks.ts`, `routes/reports.ts`)
- `POST /blocks` (auth) exactly one of `{ proId | requestId | conversationId | bookingId }` → `201 { block: { id, label, createdAt } }`. Blocks the person behind it. `requestId` is for a pro who holds a lead on that job. Idempotent. `404` for anything outside the caller's reach, `400 cannot_block_self`. `label` is what the blocker already knew them as (never the name behind a locked lead).
- `GET /blocks` (auth) → `{ blocks: [{ id, label, createdAt }] }`. The caller's own blocks. `DELETE /blocks/:id` (auth) → `204`; `404` unless it's the caller's.
- **A block in either direction** stops: messages (`409 user_unavailable`), new threads, job matching, direct requests (`400 pro_unavailable`), unlocks (`404 lead`; the lead also leaves `GET /leads/mine`), quotes and accepting them (`409 user_unavailable`), new bookings (`409 booking_disabled`) and confirming one. Their unaccepted quotes disappear from the job. Neither side is told who blocked whom. Existing threads stay readable; a confirmed booking or an accepted quote carries on.
- `POST /reports` (auth, 20/hour) `{ targetType(pro|request|message|review|booking), targetId, reason(spam|scam|harassment|inappropriate|off_platform|other), details?(≤2000) }` → `201 { ok }`. `404` unless the caller can see the target (request: a lead on it; message/booking: a party). `400 cannot_report_self`. One open report per (reporter, target); repeats are a no-op. Stores whose content it is and its text at that moment. Emails `OPS_EMAIL` (no user content), fail-soft.

## Admin (`routes/admin.ts`) — platform admins only (`users.isPlatformAdmin`, read from DB; 404 otherwise)
- **Bootstrap**: set env `ADMIN_EMAILS` (comma-separated, case-insensitive). On the next successful `POST /auth/login`, a user whose email is listed and who isn't already admin is promoted (`users.is_platform_admin = true`, one update) before tokens are issued — grants the admin surface with no DB surgery. Revoke by removing the email (stays admin until the flag is cleared in the DB).
- `GET /admin/kyc?status=pending|verified|rejected|unverified` → `{ pros: [{ id, businessName, country, city, verification, verifiedAt, createdAt, user:{id,email,displayName}, idProofKey, idProofUrl (presigned GET) }] }`.
- `POST /admin/pros/:id/verify` → `{ pro }`; sets `verification='verified'`, `verifiedAt=now`. Only a `pending` pro (`404` otherwise).
- `POST /admin/pros/:id/reject` → `{ pro }`; sets `verification='rejected'`, `verifiedAt=now`. Only a `pending` pro (`404` otherwise).
- `POST /admin/leads/:id/refund` `{ reason(ghosted|invalid_contact|duplicate|withdrawn|other, default invalid_contact), note? }` → `{ refunded:true }`. Lead refund ("Fair Shot", A1): credits the lead's `chargeMinor` back to the pro via a `refund` wallet_entries row and sets `leads.refunded_at`/`refund_reason`. Only an `unlocked`, not-yet-refunded lead: `404` if no such lead, `409 lead_not_unlocked|lead_already_refunded`. While `PAYMENTS_ENABLED=false` the credit is a 0-amount ledger row (unlocks are free).
- `POST /admin/leads/refund-ghosted` `{ hours?(1-720, default 72) }` → `{ refunded:(count), leadIds[] }`. Refunds every currently-ghosted lead (status `unlocked`, not refunded, `unlocked_at` older than `hours`, and the customer never replied — no responded quote and no customer-authored message in the (request,pro) thread). No scheduler exists yet, so a reviewer runs this; idempotent and safe to repeat. Each lead refunded in its own transaction.
- `GET /admin/reports?status=open|reviewed|dismissed` → `{ reports: [{ id, targetType, targetId, reason, details, contentSnapshot, status, reviewNote, reviewedAt, createdAt, reporter:{id,email,displayName}, reportedUser:{id,email,displayName,suspended}|null }] }`. Newest first, 100 at most.
- `POST /admin/reports/:id/resolve` `{ status(reviewed|dismissed), action?(none|remove_content|suspend_user), note? }` → `{ ok }`. Closes every open report on the same target. `remove_content`: message text replaced, review hidden and the rating recomputed, job blanked and closed (`400 nothing_to_remove` for a pro or booking). `suspend_user`: blocks sign-in, signs them out, pauses their pro profile, closes open jobs, withdraws quotes, cancels live bookings. `409 report_already_resolved|cannot_suspend_admin`.
- `POST /admin/users/:id/unsuspend` → `{ ok }`; `404` if not suspended. The pro profile stays paused until its owner reactivates it.
- `GET /admin/stats` → platform-wide dashboard aggregates (a few filtered-count queries, no N+1). Shape:
  - `users`: `{ total (excl. deleted), emailVerified, byCountry:{IN,US}, newLast7d, newLast30d }`
  - `pros`: `{ total, active, paused, verified, pendingKyc, unverified, byCountry:{IN,US}, withNoLeads (never fanned a lead), newLast7d }`
  - `requests`: `{ total, byStatus:{open,matched,closed,expired}, byCountry:{IN,US}, newLast7d, newLast30d, openWithNoQuotes }`
  - `leads`: `{ total, byStatus:{available,unlocked,passed,expired}, unlockRate (unlocked/total) }`
  - `quotes`: `{ total, byStatus:{sent,accepted,declined,withdrawn}, avgPerRequest (quotes/requests), acceptanceRate (accepted/(sent+accepted), approximate — a quote leaves 'sent' once decided) }`
  - `reviews`: `{ total, avgStars (platform-wide, 2dp) }`
  - `conversion`: `{ requestsMatchedRate ((matched + closed-with-hire)/total requests) }`
  - `money` (populated even when `PAYMENTS_ENABLED=false`): `{ walletBalanceTotalMinor:{IN,US}, topupsCount:{IN,US}, topupsTotalMinor:{IN,US}, gstCollectedMinor:{IN,US} (paid top-ups), leadChargeRevenueMinor:{IN,US} (sum of -amount on wallet_entries kind=lead_charge) }`. All minor units; IN=INR, US=USD.
  - `topCategories`: `[{ slug, name, count }]` (top 5 by request count); `topCities`: `[{ city, count }]` (top 5)
  - `recent`: `{ signups:[{displayName,country,createdAt}], requests:[{title,city,status,createdAt}] }` (last 5 each; no PII beyond display name)

## Intake (E2) (`routes/intake.ts`)
- `POST /intake/classify` (public, rate-limited) `{ text, country? }` → `{ suggestions: [{ categoryId, slug, name, score }] (top 3, may be empty), title, description }`. "Describe your problem" → a deterministic keyword classifier (`lib/intake.ts`, no external LLM) suggests categories and drafts a title; the web post form prefills from it.

## Requests / jobs (`routes/requests.ts`)
- `POST /requests` (auth, email-verified) `{ categoryId, title, description?, city, area?, lat?, lng?, budgetMinMinor?, budgetMaxMinor?, timing(urgent|within_week|flexible), photoKeys[], contactName, contactPhone, turnstileToken?, targetProId? }` → `201 { request, matchedPros }`. **Notifies** every matched pro's user (email + push + WhatsApp/SMS, `lib/notify.ts`): category + city + timing + budget teaser, **no customer contact** (that's gated behind unlock), link to the leads inbox. Fire-and-forget. (A5: WhatsApp for IN / SMS for US via Twilio, fail-soft — off unless `TWILIO_*` set.)
  - **B4 geo matching**: a pro matches when same-city OR the request `area` ∈ the pro's `serviceAreas` OR (new) the request `lat/lng` falls within the pro's `baseLat/baseLng` + `serviceRadiusKm` (haversine km, no PostGIS). The radius branch is inert unless both the request carries coords and the pro has a base point + radius; the `MAX_LEADS_PER_REQUEST` cap is unchanged.
  - **B1 direct contact**: when `targetProId` is set, the request is sent to that ONE pro (a single targeted lead, `matchedPros: 1`) instead of fanning out. The pro is validated like the matcher would (active, same country, offers the `categoryId`, not the caller): `404 pro` if no such pro; `400 cannot_contact_self|pro_unavailable|pro_other_country|pro_category_mismatch`. Contact is still revealed only on unlock (never auto-revealed); exempt from `MAX_LEADS_PER_REQUEST` since it's one lead on its own new request.
- `GET /requests/mine` (auth) → `{ requests: [...+quoteCount] }`.
- `GET /requests/:id` (auth, owner) → `{ request, quotes: [...with pro summary] }`. `request` carries `leadCount` (how many pros got the job — B5) and `hasReview` (bool — gates the review nudge, C3); each quote carries `lineItems` (`[{label,amountMinor}]|null` — A4).
- `POST /requests/:id/close` (auth, owner) → `{ request }`.

## Leads (pro side) (`routes/leads.ts`)
- `GET /leads/mine?status=` (auth=pro) → `{ leads[], paymentsEnabled, walletBalanceMinor }`. Contact null until unlocked. Each lead carries `refundedAt`/`refundReason` (non-null once its unlock charge was credited back — see admin lead refund) and `othersOnLead` (how many other pros also got this lead — B5).
- `POST /leads/:id/unlock` (auth=pro) → `{ lead:{..,priceMinor}, contact, request }`. **A2 charge-on-response: unlocking is always FREE.** It freezes the would-be price on the lead (`price_minor` = `PAYMENTS_ENABLED ? leadPrice : 0`); the pro is debited that amount only when the customer first responds — the **accept / decline / customer-message** handlers fire a deferred, fire-and-forget charge (`lib/leadCharge.ts`, idempotent via `leads.charged_at`; never blocks the customer). Idempotent unlock. `409 lead_not_available|request_not_open`. `GET /leads/mine` leads expose `priceMinor` + `chargedAt`. _Note: fully-correct behaviour once payments are on needs a reserve-at-unlock/held-balance model so a broke pro can never leave a charge unfired — deferred as the payments-on prerequisite._
- `POST /leads/:id/pass` (auth=pro) → `{ lead }`.

## Quotes (`routes/quotes.ts`)
- `POST /requests/:id/quote` (auth=pro, lead unlocked) `{ priceMinMinor?, priceMaxMinor?, message?, lineItems? }` → `201 { quote }`. **A4:** `lineItems` = `[{label, amountMinor}]` (1-20); when present the price is the sum (`priceMin==priceMax==sum`) and any `priceMin/Max` in the body is ignored. Without `lineItems`, `priceMinMinor` is required (`400 price_or_line_items_required`), `priceMaxMinor` optional (band). `400 price_max_below_min`. `409 unlock_lead_first|already_quoted|request_not_open`. **Notifies** the request's customer (email + push + WhatsApp/SMS): pro business name + price, link to the request detail. Fire-and-forget.
- `GET /quotes/mine` (auth=pro) → `{ quotes: [...+requestTitle,requestStatus] }`.
- `POST /quotes/:id/withdraw` (auth=pro) → `{ quote }`.
- `POST /quotes/:id/accept` (auth=customer, owns request) → `{ quote }`; request → `matched`, hires the pro. **Notifies** the quoting pro's user (email + push): "you've been hired" + job title + customer-will-contact note, link to their quotes. Fire-and-forget.
- `POST /quotes/:id/decline` (auth=customer) → `{ quote }`.

## Reviews (`routes/reviews.ts`)
- `POST /requests/:id/review` (auth=customer, request matched) `{ stars(1-5), comment? }` → `201 { review }`; request → `closed`, pro reputation recomputed.
- `POST /reviews/:id/reply` (auth=pro owner) `{ reply }` → `{ review }`.

## Wallet (`routes/wallet.ts`)
- `GET /wallet` (auth=pro) → `{ balanceMinor, currency, paymentsEnabled, minTopupMinor, gstRateBps, entries[] }`. `gstRateBps` is the top-up GST rate (IN only; US = 0), for client-side preview. `entries[]` includes `refund` rows (lead refunds / Fair Shot) alongside `topup`/`lead_charge`.
- `POST /wallet/topup` (auth=pro) `{ amountMinor }` → `{ topupId, provider("razorpay"|"stripe"), currency, amountMinor, gstMinor, totalMinor, gstRateBps, redirectUrl, razorpay:{keyId,orderId}|null, stripe:{checkoutUrl}|null }`. Creates a pending `wallet_topups` row + a gateway intent. The pro is charged `totalMinor` (= `amountMinor` + GST; GST only for IN) and credited `amountMinor` on the webhook. Returns `409 payments_disabled` when `PAYMENTS_ENABLED` is off **or** the region's gateway keys are unset; `400 below_min_topup` under the region minimum.
- `GET /wallet/invoices` (auth=pro) → `{ currency, gstNumber, invoices: [{ id, invoiceNumber, provider, amountMinor, gstMinor, totalMinor, gstRateBps, paidAt }] }`. The pro's paid top-ups (GST invoices for IN), newest first.

## Webhooks (`routes/webhooks.ts`) — gateway→API, no JWT; HMAC-verified over the raw body
- `POST /webhooks/razorpay` (header `X-Razorpay-Signature`, HMAC-SHA256 with `RAZORPAY_WEBHOOK_SECRET`). On `payment.captured`/`order.paid` credits the matching top-up idempotently. `400 invalid_signature` on a bad signature, else `200 { ok }`.
- `POST /webhooks/stripe` (header `Stripe-Signature`, scheme `t=…,v1=…` with `STRIPE_WEBHOOK_SECRET`, 5-min tolerance). On a paid `checkout.session.completed` credits the matching top-up idempotently. `400 invalid_signature` on a bad signature, else `200 { ok }`.

## Misc
- `GET /health` → `{ ok, commit, startedAt }`.
- `POST /contact` `{ name, email, message }` → `202 { ok }` (relays to ops).
- `GET /metrics` (bearer `METRICS_TOKEN`; 503 if unset) → `{ app, ok, commit, counts }`.
