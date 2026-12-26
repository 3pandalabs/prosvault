import "dotenv/config";
import { z } from "zod";

// Validated once at import. Every process that touches the database (API, seed)
// loads this; pure modules (lib/region, lib/paymentRail, lib/leadPricing)
// deliberately do not, so unit tests run without any environment.
const optional = z.string().optional().default("");
const bool = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(8080),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 chars (openssl rand -hex 32)"),

  // The web origin. Used for CORS and for absolute links in emails (password
  // reset). CORS_ORIGINS adds extra comma-separated origins (local dev, previews).
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  CORS_ORIGINS: optional,

  // Monetization master switch. Off (default) = free marketplace: no lead charges,
  // top-ups disabled. Flip on only once payments/provider.ts has a real gateway.
  PAYMENTS_ENABLED: bool,

  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1).default("prosvault-media"),
  R2_ENDPOINT: z.string().url(),

  // Optional: unset -> GET /metrics answers 503 and nothing else changes.
  METRICS_TOKEN: optional,

  // Shared org mail gateway. Optional: unset (or a gateway that refuses
  // ProsVault, which has no verified sender yet) -> sends are logged and skipped.
  MAILER_URL: optional,
  MAILER_TOKEN: optional,

  // Direct SMTP (a Gmail app password for 3pandalabs@gmail.com). With SMTP_USER
  // and SMTP_PASS set, mail goes out over SMTP and the gateway is skipped.
  // Port 587 (STARTTLS), not 465: Hetzner blocks outbound 25 and 465.
  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  EMAIL_FROM_NAME: z.string().default("ProsVault"),
  // Header From address. Unset -> falls back to SMTP_USER (e.g. a Gmail app-password
  // account). Set to a Brevo-verified sender on the authenticated domain
  // (prosvault@3pandalabs.com) to send branded instead of from the raw SMTP login.
  EMAIL_FROM_ADDRESS: optional,

  // Where the web /contact form relays messages (Reply-To = the sender).
  OPS_EMAIL: z.string().default("support@3pandalabs.com"),

  // "ProsVault New user" alert recipient. `off` disables. Default org inbox.
  NEW_USER_ALERT_EMAIL: z.string().default("3pandas@3pandalabs.com"),

  // Shared with the web Worker (sent as X-Internal-Secret on api-internal calls).
  // Only with it is X-Client-IP trusted for rate-limit keys. Optional.
  INTERNAL_SHARED_SECRET: optional,

  // Comma-separated emails that auto-promote to platform admin on next login
  // (bootstrap: grant yourself the admin surface via env, no DB surgery).
  // Case-insensitive; unset -> no auto-promotion. See api/ROUTES.md.
  ADMIN_EMAILS: optional,

  // Cloudflare Turnstile bot check (lib/turnstile.ts). Optional, like the mailer:
  // unset TURNSTILE_SECRET -> the check is disabled and signup/post-a-job behave
  // exactly as before. When set, those requests must carry a token that
  // siteverify accepts from one of TURNSTILE_HOSTNAMES.
  TURNSTILE_SECRET: optional,
  TURNSTILE_HOSTNAMES: z.string().default("prosvault.3pandalabs.com"),

  // --- Wallet top-up payment gateways (payments/provider.ts) ----------------
  // All optional: the gateway is only used when PAYMENTS_ENABLED is true AND the
  // keys for the needed region are set. Any unset -> topupProvider() falls back
  // to the disabled provider (POST /wallet/topup returns payments_disabled).
  // IN top-ups go through Razorpay (Orders API + webhook), US through Stripe
  // (Checkout Session + webhook). Keys live ONLY here; see infra/payments.md.
  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,

  // GST invoicing (IN). GST_NUMBER is the platform's own GSTIN, printed on
  // invoices and required before IN top-ups should be enabled. GST_RATE_BPS is
  // the tax rate in basis points (1800 = 18%, the default SAC rate for the
  // online-marketplace service). GST_LEGAL_NAME / GST_ADDRESS are optional
  // invoice header fields. A top-up charges amount + GST; the pro is credited
  // the amount and the GST is the platform's tax collected.
  GST_NUMBER: optional,
  GST_RATE_BPS: z.coerce.number().int().min(0).max(10_000).default(1800),
  GST_LEGAL_NAME: optional,
  GST_ADDRESS: optional,

  // Optional Expo push access token (lib/push.ts). When the Expo project has
  // "Enhanced Security for Push Notifications" on, Expo requires this bearer on
  // every /push/send call. Unset -> pushes still go out unauthenticated (fine
  // for projects without enhanced security). A bad/missing token only means the
  // push fails soft; email still delivers and no user action fails.
  EXPO_ACCESS_TOKEN: optional,

  // Twilio (optional) for WhatsApp (IN) / SMS (US) lead & quote alerts (lib/sms.ts).
  // Blank -> SMS/WhatsApp disabled, fail-soft like the mailer. One Twilio account
  // drives both channels; set the From for each region you want to enable. Real
  // sends can't be exercised without live creds (IN WhatsApp also needs an approved
  // sender + template). TWILIO_WHATSAPP_FROM example: whatsapp:+14155238886.
  TWILIO_ACCOUNT_SID: optional,
  TWILIO_AUTH_TOKEN: optional,
  TWILIO_SMS_FROM: optional,
  TWILIO_WHATSAPP_FROM: optional,

  // Referral / invite program (E3, lib/referral.ts). Rewards are bonus lead-credits
  // paid into a PRO wallet, sized as "N free leads" × the region's default lead
  // price (so the value is currency-correct for IN and US alike). 0 for either ->
  // that side earns nothing. Defaults: inviter 5 leads, invitee 3. These are real
  // wallet credits now and spendable once PAYMENTS_ENABLED flips on.
  REFERRAL_REFERRER_BONUS_LEADS: z.coerce.number().int().min(0).max(1000).default(5),
  REFERRAL_REFERRED_BONUS_LEADS: z.coerce.number().int().min(0).max(1000).default(3),

  GIT_COMMIT: optional,
  SOURCE_COMMIT: optional,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  throw new Error(`Invalid environment: ${issues}`);
}

const e = parsed.data;

export const env = {
  ...e,
  CORS_ORIGINS: [e.WEB_ORIGIN, ...e.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)],
  // Normalised to a lowercased list for a case-insensitive membership check at login.
  ADMIN_EMAILS: e.ADMIN_EMAILS.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
  // Coolify injects SOURCE_COMMIT at runtime; GIT_COMMIT is a manual override.
  GIT_COMMIT: e.SOURCE_COMMIT || e.GIT_COMMIT || "unknown",
};
