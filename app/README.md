# ProsVault mobile app

Expo + Expo Router + TypeScript app for ProsVault — the two-sided local-services
lead marketplace (India + USA). Talks to the live API at
`https://api.prosvault.3pandalabs.com`. Mirrors the 3PandaLabs family conventions
(see sibling `borrowvault/app`): indigo brand (`#4f46e5`), hammer motif, light theme,
tokens in SecureStore, a typed fetch client with refresh-token rotation.

## Run it

```bash
cd app
npm install          # uses .npmrc legacy-peer-deps
npx expo start       # scan the QR with Expo Go, or press a/i for emulator/simulator
```

The app reads `EXPO_PUBLIC_API_URL` from `app/.env` (already pointed at production).
Override it with an `.env.local` for a local API.

```bash
npm run typecheck    # tsc --noEmit
npm run lint         # expo lint
```

## EAS builds (later step — not run yet)

`eas.json` is set up (preview/production channels, bundle id
`com.threepanda.prosvault` for both iOS and Android, matching BorrowVault's scheme).
Building/submitting via EAS is a deliberate later step and has **not** been run here:

```bash
# later, from a machine logged in to the 3pandalabs Expo account:
eas build --profile preview --platform android
eas submit --profile production --platform android
```

Before the first EAS build, replace the placeholder EAS `projectId` in `app.json`
(`eas init`) and swap the placeholder indigo-hammer icons in `assets/` for the real
brand art.

## Flows implemented

- **Auth** — login, signup (name, email, password, country IN/US, phone → E.164),
  forgot-password, email-verify banner + resend. Tokens in `expo-secure-store`,
  single-flight refresh-and-retry on 401 (`src/lib/api.ts`), `AuthProvider`/`useAuth`.
- **Customer ("Find a pro" tab)** — post a job (category picker from `GET /categories`,
  title/description/city/area/timing/budget/contact → `POST /requests`), My jobs list
  (`GET /requests/mine`), job detail with quotes (`GET /requests/:id`), accept/decline a
  quote, close a job, and leave a review once matched (`POST /requests/:id/review`).
- **Browse** — `GET /pros` with country/category/city filters, pro profile + reviews
  (`GET /pros/:id`).
- **Pro ("Work" tab)** — onboard (`POST /pros`; no payment details are collected), Leads
  (`GET /leads/mine`), unlock a lead (`POST /leads/:id/unlock`, free while payments off)
  to reveal the customer's contact + call them, send a quote (`POST /requests/:id/quote`),
  pass a lead, My quotes (`GET /quotes/mine`).
- **Account tab** — profile, edit name/phone (`PATCH /me`), sign out, become-a-pro link.

Navigation: bottom tabs split the customer side ("Find a pro"), the pro side ("Work"),
and "Account"; detail/create screens are stack routes under `app/browse`, `app/job`,
`app/lead`, `app/pro`.

Money is always integer minor units (paise/cents); `formatMinor` in `src/lib/format.ts`
renders `₹`/`$` per the job's or user's country.

## Not in this pass (TODOs)

- **Chat** — the API has `/conversations` + `/requests/:id/conversation`; not wired in the app yet.
- **Uploads** — portfolio / job / KYC image uploads (`/uploads/presign` → PUT). Job and
  pro-profile screens send `photoKeys: []` for now.
- **KYC / verification** — `POST /pros/me/kyc` ID upload for the Verified badge.
- **Payments / wallet** — `GET /wallet` + `/wallet/topup`; leads are free while
  `PAYMENTS_ENABLED=false`, so no top-up UI. Server returns `payments_disabled` otherwise.
- **Push notifications** — BorrowVault wires Expo push + FCM; omitted here.
- **EAS build/submit** — configured but not run.
