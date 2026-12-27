# ProsVault — TODO (deferred; agreed 2026-12-11)

Everything below is intentionally parked for later. The app is live (web + API + mobile APK),
with admin stats, US payments (Stripe **test** mode), and transactional notifications all shipped.

## Growth / liquidity (highest leverage for a marketplace)
- [ ] **SEO landing pages** — auto-generated `/{category}-in-{city}` pages (e.g. "Plumbers in Bengaluru", "Web developers in New York") + FAQPage/JSON-LD. The Thumbtack growth engine; mirrors the TransitVault `/routes` playbook.
- [ ] **Cold-start plan** — seed/invite pros in 1–2 launch cities × a few categories so early customers actually get quotes; give new pros their **first N leads free**.
- [ ] **Referral incentives** (customer + pro).

## Payments
- [ ] **Flip US payments live** — swap Stripe **test** keys → **live** restricted key + live webhook, update Coolify env, redeploy. (Do this before onboarding real US pros; today real US top-ups only accept test cards.)
- [ ] **India payments** — create Razorpay account + keys, complete **GST registration** (GSTIN), set `RAZORPAY_*`/`GST_*` on Coolify, then enable IN. See `infra/payments.md`.

## Mobile app
- [ ] **New EAS build to activate push** — `expo-notifications` is wired but needs a native rebuild; the current APK (`c77a3834`) predates the push + hammer-icon... (icons are in, push needs rebuild). Run `cd app && eas build -p android --profile preview`.
- [ ] **Mobile chat screen** — chat exists on web + in the API; the app has no chat UI yet (message push taps currently route to home).
- [ ] **Mobile uploads + KYC** screens (presign→PUT; `POST /pros/me/kyc`).
- [ ] **iOS build** + App Store / Play Store submissions (needs Apple Developer account). Replace the placeholder EAS project icon on expo.dev.

## Trust, safety & launch hardening
- [ ] **Enable Turnstile** — wired but off; create a managed widget for `prosvault.3pandalabs.com` (+localhost), set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (web) + `TURNSTILE_SECRET` (API).
- [ ] **Email deliverability** — confirm SPF/DKIM for `3pandalabs.com` / the Gmail sender before heavy sending.
- [ ] **Error/crash monitoring** — Sentry or a Loki alert (nothing alerts on prod errors today).
- [x] **Reports / moderation**: report and block in the app, queue at `/admin/reports` (remove content, suspend, lift).

## Product polish
- [ ] Pro-side: saved-search **lead alerts**, **availability** toggle, portfolio polish.
- [ ] **Notification preferences** (per-user email/push opt-out) + optional daily digest.
- [ ] Render job/request photos on more views; general photo polish.

## Housekeeping
- [ ] Remove throwaway **test accounts** from prod DB: `smtptest*@example.com`, `3pandalabs+pvustest@gmail.com`, `3pandalabs+uscust@gmail.com`, `provault@3pandalabs.com`, `3pandalabs+admin@gmail.com`, plus the NYC test job + quote. (No admin delete-user tool yet — would need a small admin endpoint or a DB cleanup.)
