# ProsVault on Google Play (USA and India)

The Android app is a **Trusted Web Activity** (this folder, Bubblewrap layout copied from TaxVault's `android/`).
Chrome shows `https://prosvault.3pandalabs.com` full screen, starting at `/?source=twa`. Every web deploy updates the
app at once. Rebuild the AAB only when the name, icon, colours, start URL, shortcuts or version change. The Expo app in
`app/` is a different app and is not what goes to Play.

Package `com.threepandalabs.prosvault` · version 1.0.0 (versionCode 1) · minSdk 24, targetSdk 36. Play has required
target API 36 for new apps since 31 August 2026
([source](https://developer.android.com/google/play/requirements/target-sdk), read 2026-12-26). Shortcuts: Post a job,
My jobs and leads, Messages. **No user-facing permissions**, no push (the site has no web push). If a user taps "Use my
location", Chrome asks for it, not the app.

**Free.** No Play Billing, no price, buy button or paid feature. Prices in the app are quotes between a customer and a
pro, for work done offline and paid for outside the app. If `PAYMENTS_ENABLED` is ever switched on, lead credits would be
a digital purchase: sort out Play Billing before the app can reach that screen.

Items marked **[OWNER]** need a decision or a check by the owner.

## Before you submit
1. Merge and deploy the API first (migration 0011 runs at container start), then the web app.
2. Check these open without signing in: `/privacy`, `/terms`, `/community-rules`, `/delete-account`,
   `/.well-known/assetlinks.json`.
3. **[OWNER]** Get the Terms and Privacy pages legally reviewed.
4. **[OWNER]** Report alerts go to the API's `OPS_EMAIL` (default support@3pandalabs.com). Make sure someone reads that
   inbox, and look at `/admin/reports` every day. Google expects reports to be acted on.
5. Create the two reviewer accounts (see App access).

## Signing
- The upload key is kept outside git, in private storage.
  - SHA-256 `8D:8A:33:CC:14:8C:02:C0:7E:47:1B:FD:0E:09:A9:69:19:0B:3A:49:DE:AD:E5:B5:68:5C:82:A1:57:E0:8C:07`
- `web/src/app/.well-known/assetlinks.json/route.ts` has the upload key only. After the app exists in Play Console, add
  **every** Play App Signing SHA-256 ("Copy all certificate fingerprints") and deploy the web app. Until then, installs
  from Play show a browser address bar.
- Check: https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://prosvault.3pandalabs.com&relation=delegate_permission/common.handle_all_urls

## Build
```bash
cd android
export JAVA_HOME=~/.bubblewrap/jdk/jdk-17.0.21+9 ANDROID_HOME=~/.bubblewrap/android_sdk
export PATH="$JAVA_HOME/bin:$PATH"   # apksigner.bat needs java on PATH
# local.properties (untracked): sdk.dir=<your Android SDK>
# bump appVersionCode (+1 every upload) and appVersionName in twa-manifest.json AND app/build.gradle
./gradlew bundleRelease assembleRelease
# sign (gradle output is unsigned); BT=~/.bubblewrap/android_sdk/build-tools/36.1.0
#   AAB: jarsigner -keystore <upload.jks> -signedjar prosvault-<ver>-<code>.aab app/build/outputs/bundle/release/app-release.aab upload
#   APK: $BT/zipalign -p 4 app/build/outputs/apk/release/app-release-unsigned.apk aligned.apk
#        $BT/apksigner sign --ks <upload.jks> --ks-key-alias upload --out prosvault-<ver>-<code>.apk aligned.apk
# verify: jarsigner -verify <aab>; apksigner verify --print-certs <apk> (SHA-256 must match the one above)
```
Signed builds are kept outside git. Upload `prosvault-1.0.0-1.aab`; the `.apk`
is for sideload testing.

Graphics (`cd android/tools && npm install`):
- `npm run graphics` draws all icons, `store_icon.png` and the feature graphic from `web/src/app/icon.svg`.
- `npm run screenshots` builds the site locally, fills it with made-up data and saves 1080x1920 phone screenshots to
  `$STORE_DIR/phone-screenshots/en-US` and `en-IN`. Run it again after any visible change to the site.

## Store settings
- **App name (30 max):** ProsVault by 3PandaLabs (23)
- **App or game:** App. **Free or paid:** Free (can't be changed to paid later).
- **Category:** House & Home. **[OWNER]** Business is the alternative, since the categories also cover design, IT and accounting.
- **Email:** 3pandas@3pandalabs.com · **Phone:** +1 (332) 316-8453 · **Website:** https://prosvault.3pandalabs.com
- **Privacy policy:** https://prosvault.3pandalabs.com/privacy
- **Account deletion URL:** https://prosvault.3pandalabs.com/delete-account
- **Countries:** United States and India only.
- **[OWNER]** Play shows the organization's registered address on the store page by itself. Check in Play Console →
  Developer account which address it shows before publishing.

## Store listing: English (United States), en-US, default
**Short description (80 max):**
> Post a job and get quotes from local pros. Free for customers and pros.

**Full description:**
> Need a plumber, a cleaner, an electrician or a web designer? Tell ProsVault what you need, and local pros can send you quotes. You choose who to hire.
>
> FOR CUSTOMERS
> • Post a job in a few steps. Add photos if they help
> • Compare quotes and read each pro's profile and reviews
> • Message a pro before you decide
> • Contact a pro directly, or ask for a time with pros who take bookings
> • Save pros you like for later
>
> FOR PROS
> • Create a profile with your services, area and photos of your work
> • See jobs near you that match what you do
> • Send a quote and chat with the customer
> • Set your hours and take booking requests
>
> WHAT YOU CAN FIND
> Plumbing, electrical work, cleaning, painting, carpentry, pest control, appliance repair, renovation, gardening, moving, accounting, web and graphic design, photography, IT support and more. Who is available depends on your area.
>
> FREE TO USE
> ProsVault is free for customers and pros. You and your pro agree on the price and how to pay, and you pay the pro directly. ProsVault doesn't handle that payment.
>
> STAY SAFE
> • Report any profile, job, quote, review, booking or message
> • Block anyone you don't want to hear from
> • Pay after the work is done, and avoid large deposits
> • Some pros choose to have an ID document checked, and their profile shows it. This is not a background check, and we don't check licenses or insurance. Ask your pro about both
>
> ProsVault connects customers and pros. It doesn't do the work, employ the pros or guarantee the result. You must be 18 or older to have an account.
>
> You can delete your account at any time from your profile.
>
> Questions? Email 3pandas@3pandalabs.com.

## Store listing: English (India), en-IN
**Short description (80 max):**
> Post a job and get quotes from local pros near you. Free for everyone.

**Full description:**
> Need a plumber, an electrician, AC service, deep cleaning or a CA? Tell ProsVault what you need, and local pros can send you quotes. You choose who to hire.
>
> FOR CUSTOMERS
> • Post a job in a few steps. Add photos if they help
> • Compare quotes and read each pro's profile and reviews
> • Message a pro before you decide
> • Contact a pro directly, or ask for a time with pros who take bookings
> • Save pros you like for later
>
> FOR PROS
> • Create a profile with your services, area and photos of your work
> • See jobs near you that match what you do
> • Send a quote and chat with the customer
> • Set your hours and take booking requests
>
> WHAT YOU CAN FIND
> Plumbing, electrical work, AC service, home and deep cleaning, painting, carpentry, pest control, appliance repair, renovation, gardening, packers and movers, accounting and CA, web and graphic design, photography, IT support and more. Who is available depends on your city.
>
> FREE TO USE
> ProsVault is free for customers and pros. You and your pro agree on the price and how to pay, and you pay the pro directly. ProsVault doesn't handle that payment.
>
> STAY SAFE
> • Report any profile, job, quote, review, booking or message
> • Block anyone you don't want to hear from
> • Pay after the work is done, and avoid large advance payments
> • Never share an OTP or password with anyone
> • Some pros choose to have an ID document checked, and their profile shows it. This is not a background check, and we don't check licences or qualifications. Ask your pro about both
>
> ProsVault connects customers and pros. It doesn't do the work, employ the pros or guarantee the result. You must be 18 or older to have an account.
>
> You can delete your account at any time from your profile.
>
> Questions? Email 3pandas@3pandalabs.com.

**Release notes (1.0.0), both languages:**
> First release. Post a job, compare quotes, chat with pros and book a time.

**Graphics** (in `$STORE_DIR`): `icon-512.png`, `feature-graphic-1024x500.png`, and
`phone-screenshots\en-US\1..6` for en-US, `phone-screenshots\en-IN\1..6` for en-IN.
Alt text: 1 list of local pros, 2 post-a-job form, 3 two quotes for a job, 4 chat with a pro, 5 a pro's profile,
6 a job a pro can quote on.

## App content answers
**Ads:** No.

**App access:** "All or some functionality is restricted". Add two sets of instructions. **[OWNER]** Create both accounts,
confirm their emails (an unconfirmed account can't post a job), keep the logins out of git, and never use a
real person's details.
1. Name "Customer". Username `<CUSTOMER_REVIEWER_EMAIL>`, password `<CUSTOMER_REVIEWER_PASSWORD>`.
   > Tap the menu, then Log in. No code or 2-step check is needed. Dashboard shows a posted job with a quote: open it to see Message, Report and Block. "Post a job" starts a new one. Report and Block are also on every pro profile and in chat. Profile → Delete account shows the deletion page (please don't confirm it on this account).
2. Name "Pro". Username `<PRO_REVIEWER_EMAIL>`, password `<PRO_REVIEWER_PASSWORD>`.
   > Tap the menu, then Log in. Dashboard → Leads shows a customer's job. Tap Unlock (free) to see the contact details, then send a quote. Dashboard → Messages opens the chat. Community rules: https://prosvault.3pandalabs.com/community-rules

   Set up before submitting: the pro is in the same city and category as the customer, has unlocked and quoted one job, and
   has one more job still locked.

**Content rating (IARC):** email 3pandas@3pandalabs.com. Category: the one covering social networking, forums and
user-generated content, if the form offers it; otherwise "All other app types".
- Violence, blood, fear, sexual content, nudity, bad language, drugs, alcohol, tobacco, crude humour: No.
- Gambling, real or simulated, or cash prizes: No.
- Users can interact or exchange content (chat, photos, reviews): **Yes**.
- Users can block others and report users or content: **Yes**. Chat is moderated: by report, not before it is sent.
- Shares a user's location with other users: **No** for exact location (it is only used to match). City and area are
  text the user types, and other users see them. If the form counts that, answer Yes. **[OWNER]**
- Digital purchases: No. Web browser or search engine: No. News: No.

**Target audience:** 18 and over only. Not appealing to children. (Sign-up requires confirming 18+.)

**News:** No. **Government:** No. **Health:** none of the features. **Financial features:** "My app doesn't provide any
financial features" (it holds, moves and lends no money).

**Child safety standards:** Play asks for this in the Social and Dating categories. It should not appear for House & Home.
If it does, the community rules page bans child abuse material and says we report it. **[OWNER]** name the contact.

**User-generated content** (rules: https://support.google.com/googleplay/android-developer/answer/9876937):
- Terms and rules accepted at sign-up, before anything can be posted: `/signup`, `/terms`, `/community-rules`.
- Report: pro profiles, quotes, reviews, jobs, bookings, each chat message. Block: profiles, quotes, jobs, bookings, chat. The
  API enforces a block for chat, matching, direct contact, quotes and bookings.
- Moderation: `/admin/reports` can remove content or suspend a user. An email alert goes out for each report.

**Data safety**
- Collects or shares required data types: Yes. Encrypted in transit: Yes. Users can request deletion: Yes, URL above.
- Account creation: username and password.
- **Shared with third parties: No.** A customer's name and phone reach a pro only when the pro unlocks that customer's
  job or the customer books them: the user starts it and expects it, which Google doesn't count as sharing. Hosting, storage, email, text-message
  and bot-check companies work for us as service providers, which Google doesn't count either.
- None of it is processed only in memory. No data is sold or used for ads.

| Data type | Required? | Purpose | Where in the app |
|---|---|---|---|
| Name | Required | App functionality, Account management | sign-up, job contact |
| Email address | Required | App functionality, Account management, Developer communications, Fraud prevention and security | sign-up |
| User IDs | Required | App functionality, Account management, Fraud prevention and security | account id |
| Phone number | Required | App functionality, Account management | sign-up, job contact |
| Approximate location | Required | App functionality | typed city and area on jobs and pro profiles |
| Precise location | Optional | App functionality | "Use my location" when posting a job or setting up a pro profile |
| Other in-app messages | Optional | App functionality, Fraud prevention and security | chat |
| Photos | Optional | App functionality | job and portfolio photos, photo of an ID |
| Files and docs | Optional | App functionality, Fraud prevention and security | a pro's ID document (PDF) |
| Other user-generated content | Optional | App functionality, Fraud prevention and security | jobs, quotes, bookings, reviews, bios, reports |

- **Not collected:** payment info, purchase history, bank or UPI details, contacts, calendar, health, audio, web history,
  advertising or device IDs, crash logs. There is no ads or analytics SDK.
- Our visit counter stores daily totals only (page section, country, device type, referring site), with no user, device or
  IP identifier. **[OWNER]** To be extra careful, also tick App activity → App interactions, optional = No, purpose Analytics.
- Deletion: name, email, phone, password, pro profile, old saved payout values, photos, ID document, exact location, and
  the text of jobs, quotes and messages are erased. Reviews, quote prices, and wallet ledger rows stay without a name.
  Reports and the reported text stay to prevent abuse. Backups expire later. The deletion page says the same.

**Trader / organization details:** 3PandaLabs LLC, same as the other apps.

## Play Console, step by step
1. Create app: name above, default language English (United States), App, Free. Accept the declarations.
2. Dashboard → "Set up your app": fill in App content with the answers above.
3. Store settings: category and contact details. Main store listing: en-US text and graphics. Then Manage translations →
   add English (India) with its text and screenshots.
4. Test and release → Internal testing → Create release → upload `prosvault-1.0.0-1.aab`, keep Play App Signing on, add
   the release notes. Add testers.
5. App integrity / App signing → "Copy all certificate fingerprints" → add them all to `assetlinks.json/route.ts` → deploy
   the web app. Install from the internal test link and check there is no address bar. (Clear the app's data if Chrome
   cached the old answer.)
6. On a real phone check: sign up, log in, post a job with a photo, chat, report, block, unblock.
7. Turn on Managed publishing (Publishing overview), so nothing goes live by itself after approval.
8. Production → Countries → United States and India → Create release → use the same bundle → send for review. If Play
   Console asks for a closed test first, run that with the same two countries.
9. After approval, press Publish when ready.
