import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ProsVault — a two-sided local-services LEAD marketplace (a Thumbtack analog for
// IN + US). Customers post a job request; matching pros see it as a "lead",
// unlock it (free while PAYMENTS_ENABLED is off, otherwise paid from a prepaid
// credit wallet), and send a quote; the customer picks a pro and pays them
// DIRECTLY off-platform. See infra/blueprint.md and infra/regional-support.md.
//
// Money is always integer minor units (paise for INR, cents for USD — both
// 1/100) so the same column type serves both currencies. Region (currency, rail,
// phone, lead price) resolves from a user/request `country` via lib/region.ts.
//
// Enums are text + CHECK rather than pg enums: a pg enum value can't be used in
// the same transaction that adds it, and drizzle runs every pending migration in
// one transaction. The TS `enum:` option still gives compile-time typing.

const ts = (n: string) => timestamp(n, { withTimezone: true });
const minor = (n: string) => bigint(n, { mode: "number" });

export const COUNTRY_VALUES = ["IN", "US"] as const;

// ---------------------------------------------------------------------------
// Users & auth (same scheme as the other 3PandaLabs apps)
// ---------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    displayName: text("display_name").notNull(),
    phone: text("phone").notNull(),
    // The user's country. Drives currency, payment rail, phone format, lead
    // pricing and timezone (lib/region.ts). A request inherits the poster's.
    country: text("country", { enum: COUNTRY_VALUES }).notNull().default("IN"),
    // IANA zone override; null -> RegionConfig.defaultTimezone for the country.
    timezone: text("timezone"),
    isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
    // Referral / invite program (E3). referralCode is this user's own stable invite
    // code (shared via ?ref=CODE); null for legacy rows until first viewed, then
    // lazily minted. referredBy points at the user whose code brought them in (set
    // once at signup). The `referrals` table is the event/reward ledger.
    referralCode: text("referral_code").unique(),
    referredBy: uuid("referred_by"),
    // Anonymised tombstone on delete; email becomes unique so the real address
    // can sign up again.
    deletedAt: ts("deleted_at"),
    // Null until the signup address is confirmed.
    emailVerifiedAt: ts("email_verified_at"),
    // Set by an admin acting on a report. Blocks sign-in until cleared.
    suspendedAt: ts("suspended_at"),
    // When the user ticked "18 or older, and I agree to the Terms and Community rules"
    // at sign-up. Null for accounts made before the checkbox existed.
    termsAcceptedAt: ts("terms_accepted_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("users_phone").on(t.phone), check("users_country", sql`${t.country} in ('IN','US')`)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    refreshTokenHash: text("refresh_token_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_sessions_user").on(t.userId)],
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_password_reset_user").on(t.userId)],
);

export const emailVerificationTokens = pgTable(
  "email_verification_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique("email_verification_tokens_hash_unique"),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("idx_email_verification_user").on(t.userId)],
);

// ---------------------------------------------------------------------------
// Service categories (seeded by db/seed.ts; stable slugs)
// ---------------------------------------------------------------------------

export const CATEGORY_GROUPS = ["home", "professional"] as const;

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    // Top-level grouping shown in the UI (launch set: home services + professional).
    groupKey: text("group_key", { enum: CATEGORY_GROUPS }).notNull(),
    // Per-category lead price override, in minor units. Null -> the region
    // default (RegionConfig.defaultLeadPriceMinor). Interpreted in the lead's
    // own currency, so one number serves both IN and US.
    leadPriceMinorOverride: minor("lead_price_minor_override"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("categories_group").on(t.groupKey, t.sortOrder),
    check("categories_group_valid", sql`${t.groupKey} in ('home','professional')`),
  ],
);

// ---------------------------------------------------------------------------
// Pro profiles: a user's service-provider side (one per user). A user can be a
// customer without one; posting is open to everyone, offering needs this.
// ---------------------------------------------------------------------------

export const PRO_STATUSES = ["active", "paused"] as const;
export const VERIFICATION_STATUSES = ["unverified", "pending", "verified", "rejected"] as const;

export const proProfiles = pgTable(
  "pro_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id),
    // Snapshot of the owner's country at creation (matching + currency anchor).
    country: text("country", { enum: COUNTRY_VALUES }).notNull(),
    businessName: text("business_name").notNull(),
    bio: text("bio").notNull().default(""),
    // Primary service city + the localities / PIN/ZIP codes served. A request in
    // one of these (same city, or area ∈ serviceAreas) matches this pro.
    city: text("city").notNull(),
    serviceAreas: jsonb("service_areas").$type<string[]>().notNull().default([]),
    // Optional base point + radius for geo matching (km). Null -> city/area match only.
    baseLat: doublePrecision("base_lat"),
    baseLng: doublePrecision("base_lng"),
    serviceRadiusKm: integer("service_radius_km"),
    // UNUSED since 2026-12: ProsVault no longer collects payment details. Nothing
    // reads or writes these; the columns (and any old values) await a cleanup decision.
    payUpiVpa: text("pay_upi_vpa"),
    payRail: text("pay_rail", { enum: ["venmo", "zelle", "cashapp", "paypal"] }),
    payHandle: text("pay_handle"),
    status: text("status", { enum: PRO_STATUSES }).notNull().default("active"),
    // KYC / trust badge. idProofKey = R2 key of an uploaded ID (kyc/<userId>/...).
    verification: text("verification", { enum: VERIFICATION_STATUSES }).notNull().default("unverified"),
    idProofKey: text("id_proof_key"),
    verifiedAt: ts("verified_at"),
    // Prepaid lead-credit WALLET balance, minor units, never negative. Platform-
    // held stored value (only funded through a gateway when PAYMENTS_ENABLED).
    // Mirrors the sum of wallet_entries.amount_minor; both move in one tx.
    walletBalanceMinor: minor("wallet_balance_minor").notNull().default(0),
    // Denormalised reputation, recomputed from `reviews` after each new review.
    ratingAvg: doublePrecision("rating_avg").notNull().default(0),
    ratingCount: integer("rating_count").notNull().default(0),
    jobsCompleted: integer("jobs_completed").notNull().default(0),
    // Response-time reputation (C1 tiers). respondedLeadsCount = leads that got a
    // quote; fastResponseCount = those quoted within the SLA window after unlock.
    // Both bumped in the quote-create transaction; the tier is derived in
    // proPublicView (lib/pros.ts), not stored.
    respondedLeadsCount: integer("responded_leads_count").notNull().default(0),
    fastResponseCount: integer("fast_response_count").notNull().default(0),
    photoKeys: jsonb("photo_keys").$type<string[]>().notNull().default([]),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("pro_profiles_country_city").on(t.country, t.city, t.status),
    check("pro_profiles_status", sql`${t.status} in ('active','paused')`),
    check("pro_profiles_country", sql`${t.country} in ('IN','US')`),
    check("pro_profiles_wallet_nonneg", sql`${t.walletBalanceMinor} >= 0`),
    check(
      "pro_profiles_verification",
      sql`${t.verification} in ('unverified','pending','verified','rejected')`,
    ),
  ],
);

// Which categories a pro serves (M2M). A lead is created for a pro only if the
// request's category is one of these.
export const proCategories = pgTable(
  "pro_categories",
  {
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
  },
  (t) => [
    uniqueIndex("pro_categories_pk").on(t.proId, t.categoryId),
    index("pro_categories_category").on(t.categoryId),
  ],
);

// Saved / shortlisted pros (A3): a customer favourites a pro to re-contact later.
export const savedPros = pgTable(
  "saved_pros",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("saved_pros_pk").on(t.userId, t.proId),
    index("saved_pros_user").on(t.userId, t.createdAt),
  ],
);

// ---------------------------------------------------------------------------
// Referrals (E3): invite-a-pro / invite-a-customer with lead-credit incentives.
// One row per referred user (unique). A referral "qualifies" when the referred
// user creates a pro profile — the moment it brings real supply. Rewards are
// bonus lead-credits paid into a PRO wallet (the only stored value ProsVault
// holds), so each side only collects once it has a pro profile:
//   - referred side: a welcome bonus, credited when they create their pro profile
//     (i.e. at qualification).
//   - referrer side: an invite bonus, credited to their pro wallet — immediately
//     at qualification if they already have one, else deferred until they create
//     a pro profile (settleReferralsForNewPro handles both orderings).
// Amounts are snapshotted in minor units in the paying side's own currency. While
// PAYMENTS_ENABLED is off no credit is granted: a referral still qualifies, with
// zero rewards and both legs settled (lib/referral.ts).
// ---------------------------------------------------------------------------

export const REFERRAL_STATUSES = ["pending", "qualified"] as const;

export const referrals = pgTable(
  "referrals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    referrerId: uuid("referrer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The invited user. One referral per referred user (a signup is referred once).
    referredId: uuid("referred_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    // The code used at signup (snapshot; the referrer's code may be re-minted later).
    code: text("code").notNull(),
    status: text("status", { enum: REFERRAL_STATUSES }).notNull().default("pending"),
    // Reward amounts, minor units, each in the PAYING side's currency. Snapshotted
    // at qualification so later region/price changes don't move an owed reward.
    referrerRewardMinor: minor("referrer_reward_minor").notNull().default(0),
    referredRewardMinor: minor("referred_reward_minor").notNull().default(0),
    // Settlement stamps (idempotency keys): set once the matching bonus is credited.
    referrerPaidAt: ts("referrer_paid_at"),
    referredPaidAt: ts("referred_paid_at"),
    qualifiedAt: ts("qualified_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("referrals_referrer").on(t.referrerId, t.createdAt),
    check("referrals_status", sql`${t.status} in ('pending','qualified')`),
    check("referrals_not_self", sql`${t.referrerId} <> ${t.referredId}`),
    check("referrals_reward_nonneg", sql`${t.referrerRewardMinor} >= 0 and ${t.referredRewardMinor} >= 0`),
  ],
);

// ---------------------------------------------------------------------------
// Service requests (jobs a customer posts) + leads fanned out to matching pros
// ---------------------------------------------------------------------------

export const REQUEST_STATUSES = ["open", "matched", "closed", "expired"] as const;
export const TIMING_VALUES = ["urgent", "within_week", "flexible"] as const;

export const serviceRequests = pgTable(
  "service_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    // Inherited from the customer's country at post time (currency + matching).
    country: text("country", { enum: COUNTRY_VALUES }).notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    city: text("city").notNull(),
    // PIN/ZIP or locality; used to refine matching and shown to unlocked pros.
    area: text("area"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    // Optional budget band, minor units, in the request's currency.
    budgetMinMinor: minor("budget_min_minor"),
    budgetMaxMinor: minor("budget_max_minor"),
    timing: text("timing", { enum: TIMING_VALUES }).notNull().default("flexible"),
    photoKeys: jsonb("photo_keys").$type<string[]>().notNull().default([]),
    // Contact snapshot revealed to a pro only once they UNLOCK the lead.
    contactName: text("contact_name").notNull(),
    contactPhone: text("contact_phone").notNull(),
    status: text("status", { enum: REQUEST_STATUSES }).notNull().default("open"),
    // Set when the customer accepts a quote.
    hiredProId: uuid("hired_pro_id").references(() => proProfiles.id),
    hiredQuoteId: uuid("hired_quote_id"),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("service_requests_customer").on(t.customerId, t.createdAt),
    index("service_requests_match").on(t.country, t.categoryId, t.status, t.city),
    check("service_requests_status", sql`${t.status} in ('open','matched','closed','expired')`),
    check("service_requests_timing", sql`${t.timing} in ('urgent','within_week','flexible')`),
    check("service_requests_country", sql`${t.country} in ('IN','US')`),
    check(
      "service_requests_budget_order",
      sql`${t.budgetMinMinor} is null or ${t.budgetMaxMinor} is null or ${t.budgetMaxMinor} >= ${t.budgetMinMinor}`,
    ),
  ],
);

// One row per (request, pro) the request was fanned out to. The pro sees a
// teaser; unlocking reveals contact + enables a quote. Unlock charges the
// wallet only when PAYMENTS_ENABLED (charge_minor records what it cost; 0 free).
export const LEAD_STATUSES = ["available", "unlocked", "passed", "expired"] as const;

// Why an unlocked lead's charge was credited back ("Fair Shot" lead refund, A1).
// ghosted = customer never replied within the window; the others are invalid leads.
export const LEAD_REFUND_REASONS = ["ghosted", "invalid_contact", "duplicate", "withdrawn", "other"] as const;

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "cascade" }),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id),
    status: text("status", { enum: LEAD_STATUSES }).notNull().default("available"),
    unlockedAt: ts("unlocked_at"),
    // Charge-on-response (A2): unlocking is FREE; the lead price is frozen here at
    // unlock and only debited when the customer first responds (accept/decline/
    // message). priceMinor = the would-be charge (0 while payments off); chargedAt
    // = when the deferred charge actually fired (null = not yet; idempotency key).
    priceMinor: minor("price_minor").notNull().default(0),
    chargedAt: ts("charged_at"),
    // What unlocking cost, minor units. With A2 this is written once at charge time
    // (= priceMinor); 0 until then. A1 refunds credit this amount back.
    chargeMinor: minor("charge_minor").notNull().default(0),
    // Lead refund (A1): when the unlock charge was credited back, and why. Null =
    // not refunded. Set once; a refund re-credits chargeMinor via a "refund" ledger
    // entry. Stays status='unlocked' — refundedAt is the refund signal.
    refundedAt: ts("refunded_at"),
    refundReason: text("refund_reason", { enum: LEAD_REFUND_REASONS }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("leads_request_pro").on(t.requestId, t.proId),
    index("leads_pro_status").on(t.proId, t.status, t.createdAt),
    check("leads_status", sql`${t.status} in ('available','unlocked','passed','expired')`),
    check("leads_charge_nonneg", sql`${t.chargeMinor} >= 0`),
    check(
      "leads_refund_reason",
      sql`${t.refundReason} is null or ${t.refundReason} in ('ghosted','invalid_contact','duplicate','withdrawn','other')`,
    ),
    // A refund must carry a reason, and vice versa.
    check(
      "leads_refund_consistent",
      sql`(${t.refundedAt} is null) = (${t.refundReason} is null)`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Quotes: a pro's priced offer on a request (after unlocking the lead)
// ---------------------------------------------------------------------------

export const QUOTE_STATUSES = ["sent", "accepted", "declined", "withdrawn"] as const;

export const quotes = pgTable(
  "quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "cascade" }),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    // Quoted price band, minor units, in the request's currency.
    priceMinMinor: minor("price_min_minor").notNull(),
    priceMaxMinor: minor("price_max_minor"),
    // Optional itemized breakdown (A4). When set, priceMin == priceMax == sum of the
    // items, so price_min/max stay the canonical compare-key for every reader.
    lineItems: jsonb("line_items").$type<{ label: string; amountMinor: number }[]>(),
    message: text("message").notNull().default(""),
    status: text("status", { enum: QUOTE_STATUSES }).notNull().default("sent"),
    respondedAt: ts("responded_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // At most one live quote per pro per request (a withdrawn one frees the slot).
    uniqueIndex("quotes_one_active").on(t.requestId, t.proId).where(sql`status in ('sent','accepted')`),
    index("quotes_request").on(t.requestId, t.createdAt),
    index("quotes_pro").on(t.proId, t.createdAt),
    check("quotes_status", sql`${t.status} in ('sent','accepted','declined','withdrawn')`),
    check("quotes_price_nonneg", sql`${t.priceMinMinor} >= 0`),
    check(
      "quotes_price_order",
      sql`${t.priceMaxMinor} is null or ${t.priceMaxMinor} >= ${t.priceMinMinor}`,
    ),
    check("quotes_line_items_shape", sql`${t.lineItems} is null or jsonb_typeof(${t.lineItems}) = 'array'`),
  ],
);

// ---------------------------------------------------------------------------
// Auto-quote rules (B2 "Instant Match"): a pro pre-sets a price + message and
// (optionally) which of their categories it applies to; when a matching lead is
// created ProsVault auto-unlocks it and sends this quote on their behalf, so the
// customer always gets a fast response. One rule per pro. The auto-quote goes
// through the exact same unlock (free, A2) + quote path as a manual one, so the
// charge-on-response, one-active-quote and response-time invariants all hold.
// ---------------------------------------------------------------------------

export const autoQuoteRules = pgTable(
  "auto_quote_rules",
  {
    proId: uuid("pro_id")
      .primaryKey()
      .references(() => proProfiles.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(true),
    // Quoted price band, minor units, in the pro's own currency.
    priceMinMinor: minor("price_min_minor").notNull(),
    priceMaxMinor: minor("price_max_minor"),
    message: text("message").notNull().default(""),
    // Which of the pro's categories the rule fires for; empty = all of them.
    categoryIds: jsonb("category_ids").$type<string[]>().notNull().default([]),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("auto_quote_price_nonneg", sql`${t.priceMinMinor} >= 0`),
    check("auto_quote_price_order", sql`${t.priceMaxMinor} is null or ${t.priceMaxMinor} >= ${t.priceMinMinor}`),
    check("auto_quote_category_ids_shape", sql`jsonb_typeof(${t.categoryIds}) = 'array'`),
  ],
);

// ---------------------------------------------------------------------------
// Scheduling + booking (B3, TaskRabbit-style). A pro publishes a weekly
// availability (recurring windows, interpreted in the pro's timezone) and booking
// settings; a customer picks a slot and books it. The service payment stays
// off-platform: on a confirmed booking the
// customer pays them directly, however they agree; ProsVault is not involved.
// ---------------------------------------------------------------------------

// Per-pro booking configuration (one row per pro; absent/disabled = not bookable).
export const proBookingSettings = pgTable(
  "pro_booking_settings",
  {
    proId: uuid("pro_id")
      .primaryKey()
      .references(() => proProfiles.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    // Length of one bookable slot, minutes.
    slotMinutes: integer("slot_minutes").notNull().default(60),
    // Optional shown price for a slot, minor units (pro's currency). Null = "price on request".
    priceMinor: minor("price_minor"),
    // Minimum notice before a slot can be booked, and how far ahead booking is open.
    leadTimeHours: integer("lead_time_hours").notNull().default(2),
    horizonDays: integer("horizon_days").notNull().default(14),
    note: text("note").notNull().default(""),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("pro_booking_slot_pos", sql`${t.slotMinutes} between 15 and 480`),
    check("pro_booking_price_nonneg", sql`${t.priceMinor} is null or ${t.priceMinor} >= 0`),
    check("pro_booking_lead_nonneg", sql`${t.leadTimeHours} >= 0`),
    check("pro_booking_horizon_pos", sql`${t.horizonDays} between 1 and 90`),
  ],
);

// Recurring weekly availability windows (pro's timezone). weekday 0=Sunday..6=Saturday;
// start/end are minutes from local midnight. Several rows per weekday are allowed.
export const proAvailability = pgTable(
  "pro_availability",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    startMinute: integer("start_minute").notNull(),
    endMinute: integer("end_minute").notNull(),
  },
  (t) => [
    index("pro_availability_pro").on(t.proId),
    check("pro_availability_weekday", sql`${t.weekday} between 0 and 6`),
    check("pro_availability_range", sql`${t.startMinute} >= 0 and ${t.endMinute} <= 1440 and ${t.endMinute} > ${t.startMinute}`),
  ],
);

export const BOOKING_STATUSES = ["requested", "confirmed", "declined", "cancelled", "completed"] as const;

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    country: text("country", { enum: COUNTRY_VALUES }).notNull(),
    // The booked slot, absolute UTC instants (rendered in the pro's timezone).
    startAt: ts("start_at").notNull(),
    endAt: ts("end_at").notNull(),
    status: text("status", { enum: BOOKING_STATUSES }).notNull().default("requested"),
    // Shown price snapshot at booking time, minor units (pro's currency). Null = on request.
    priceMinor: minor("price_minor"),
    note: text("note").notNull().default(""),
    // Customer contact snapshot, revealed to the pro (the customer initiated this booking).
    contactName: text("contact_name").notNull(),
    contactPhone: text("contact_phone").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("bookings_pro").on(t.proId, t.startAt),
    index("bookings_customer").on(t.customerId, t.createdAt),
    // At most one live booking per pro per exact start instant (double-tap guard;
    // overlap beyond this is checked in the booking transaction).
    uniqueIndex("bookings_pro_slot_active").on(t.proId, t.startAt).where(sql`status in ('requested','confirmed')`),
    check("bookings_status", sql`${t.status} in ('requested','confirmed','declined','cancelled','completed')`),
    check("bookings_time_order", sql`${t.endAt} > ${t.startAt}`),
    check("bookings_price_nonneg", sql`${t.priceMinor} is null or ${t.priceMinor} >= 0`),
  ],
);

// ---------------------------------------------------------------------------
// Pro wallet: append-only credit ledger (schema present from day one; charging
// is gated by PAYMENTS_ENABLED). pro_profiles.wallet_balance_minor mirrors the
// running sum; both move in one transaction.
// ---------------------------------------------------------------------------

export const WALLET_ENTRY_KINDS = ["topup", "lead_charge", "refund", "bonus", "adjustment"] as const;

export const walletEntries = pgTable(
  "wallet_entries",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id),
    kind: text("kind", { enum: WALLET_ENTRY_KINDS }).notNull(),
    // Signed: positive credits the wallet (topup/refund/bonus), negative debits
    // it (lead_charge). adjustment may be either sign.
    amountMinor: minor("amount_minor").notNull(),
    // Wallet balance immediately after this entry (never negative).
    balanceAfterMinor: minor("balance_after_minor").notNull(),
    // What the entry refers to (lead id for a charge, gateway payment id for a topup).
    refType: text("ref_type"),
    refId: text("ref_id"),
    note: text("note"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("wallet_entries_pro").on(t.proId, t.id),
    check("wallet_entries_kind", sql`${t.kind} in ('topup','lead_charge','refund','bonus','adjustment')`),
    check("wallet_entries_balance_nonneg", sql`${t.balanceAfterMinor} >= 0`),
  ],
);

// ---------------------------------------------------------------------------
// Conversations + immutable messages, one thread per (request, pro)
// ---------------------------------------------------------------------------

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "cascade" }),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id),
    // The pro's user id, cached so a message sender check needs no join.
    proUserId: uuid("pro_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastMessageAt: ts("last_message_at"),
    customerLastReadSeq: bigint("customer_last_read_seq", { mode: "number" }).notNull().default(0),
    proLastReadSeq: bigint("pro_last_read_seq", { mode: "number" }).notNull().default(0),
    // Last time a "new message" notification (email/push) went to each party on
    // this thread. Used to throttle message notifications (lib/notify.ts) so a
    // burst of messages produces at most one alert per recipient per window.
    customerNotifiedAt: ts("customer_notified_at"),
    proNotifiedAt: ts("pro_notified_at"),
  },
  (t) => [
    uniqueIndex("conversations_request_pro").on(t.requestId, t.proId),
    index("conversations_customer_activity").on(t.customerId, t.lastMessageAt),
    index("conversations_pro_activity").on(t.proUserId, t.lastMessageAt),
    check("conversations_distinct_parties", sql`${t.customerId} <> ${t.proUserId}`),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("messages_seq").on(t.seq),
    index("messages_conversation_seq").on(t.conversationId, t.seq),
    check("messages_body_len", sql`char_length(${t.body}) between 1 and 2000`),
  ],
);

// ---------------------------------------------------------------------------
// Push tokens: Expo push targets registered by the mobile app (lib/push.ts).
// One row per device token; a token is globally unique and reassigned to the
// caller on re-register (upsert), so a shared device follows the current user.
// Deleted on sign-out, and pruned when Expo reports DeviceNotRegistered.
// ---------------------------------------------------------------------------

export const PUSH_PLATFORMS = ["ios", "android"] as const;

export const pushTokens = pgTable(
  "push_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The Expo push token (ExponentPushToken[...] / ExpoPushToken[...]).
    token: text("token").notNull().unique(),
    platform: text("platform", { enum: PUSH_PLATFORMS }).notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [
    index("push_tokens_user").on(t.userId),
    check("push_tokens_platform", sql`${t.platform} in ('ios','android')`),
  ],
);

// ---------------------------------------------------------------------------
// Reviews: a customer rates a pro after a job (one per request)
// ---------------------------------------------------------------------------

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id),
    stars: smallint("stars").notNull(),
    comment: text("comment"),
    // Optional pro reply (one, editable).
    proReply: text("pro_reply"),
    // Removed by an admin acting on a report: not shown and not counted in the rating.
    hiddenAt: ts("hidden_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reviews_one_per_request").on(t.requestId),
    index("reviews_pro").on(t.proId, t.createdAt),
    check("reviews_stars_range", sql`${t.stars} between 1 and 5`),
  ],
);

// ---------------------------------------------------------------------------
// User blocks. A block in EITHER direction stops new contact between the two:
// chat, job matching, direct requests, quotes and bookings (lib/blocks.ts).
// ---------------------------------------------------------------------------

export const userBlocks = pgTable(
  "user_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    blockerId: uuid("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: uuid("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // What the blocker already saw them as (business name, or the job title for a
    // still-locked lead), so the list never reveals a name they hadn't been given.
    label: text("label").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("user_blocks_pair").on(t.blockerId, t.blockedId),
    index("user_blocks_blocked").on(t.blockedId),
    check("user_blocks_not_self", sql`${t.blockerId} <> ${t.blockedId}`),
  ],
);

// ---------------------------------------------------------------------------
// Reports (lightweight moderation queue): report a pro, request or message
// ---------------------------------------------------------------------------

export const REPORT_TARGETS = ["pro", "request", "message", "review", "booking"] as const;
export const REPORT_REASONS = ["spam", "scam", "harassment", "inappropriate", "off_platform", "other"] as const;
export const REPORT_STATUSES = ["open", "reviewed", "dismissed"] as const;

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id),
    targetType: text("target_type", { enum: REPORT_TARGETS }).notNull(),
    targetId: uuid("target_id").notNull(),
    // Whose content it is, and the text as it was when reported (it may be edited or
    // deleted later). Null only on rows older than these columns.
    reportedUserId: uuid("reported_user_id").references(() => users.id),
    contentSnapshot: text("content_snapshot"),
    reason: text("reason", { enum: REPORT_REASONS }).notNull(),
    details: text("details"),
    status: text("status", { enum: REPORT_STATUSES }).notNull().default("open"),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: ts("reviewed_at"),
    reviewNote: text("review_note"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("reports_status").on(t.status, t.createdAt),
    uniqueIndex("reports_one_open").on(t.reporterId, t.targetType, t.targetId).where(sql`status = 'open'`),
    check("reports_target", sql`${t.targetType} in ('pro','request','message','review','booking')`),
    check("reports_reason", sql`${t.reason} in ('spam','scam','harassment','inappropriate','off_platform','other')`),
    check("reports_status_valid", sql`${t.status} in ('open','reviewed','dismissed')`),
  ],
);

// ---------------------------------------------------------------------------
// Wallet top-ups (the custodial payment flow, gated by PAYMENTS_ENABLED).
// A pro funds their lead-credit wallet through Razorpay (IN) / Stripe (US). A row
// is created `pending` when the intent is made; the gateway webhook flips it to
// `paid`, assigns a sequential GST invoice number, and credits the wallet via
// applyWalletDelta(kind="topup") — all in one transaction. amountMinor is the
// credit value (taxable supply), gstMinor the tax, totalMinor what was charged.
// ---------------------------------------------------------------------------

export const TOPUP_PROVIDERS = ["razorpay", "stripe"] as const;
export const TOPUP_STATUSES = ["pending", "paid", "failed"] as const;

export const walletTopups = pgTable(
  "wallet_topups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proId: uuid("pro_id")
      .notNull()
      .references(() => proProfiles.id),
    country: text("country", { enum: COUNTRY_VALUES }).notNull(),
    provider: text("provider", { enum: TOPUP_PROVIDERS }).notNull(),
    // Gateway order / checkout-session id, used to correlate the webhook.
    providerRef: text("provider_ref"),
    // Credits granted on success (taxable supply value), minor units.
    amountMinor: minor("amount_minor").notNull(),
    // GST charged on top, minor units.
    gstMinor: minor("gst_minor").notNull().default(0),
    // What the gateway collected (amountMinor + gstMinor), minor units.
    totalMinor: minor("total_minor").notNull(),
    // GST rate snapshot (basis points) applied at creation.
    gstRateBps: integer("gst_rate_bps").notNull().default(0),
    status: text("status", { enum: TOPUP_STATUSES }).notNull().default("pending"),
    // Assigned only when paid: sequential GST invoice number + its financial year.
    invoiceNumber: text("invoice_number"),
    invoiceFy: text("invoice_fy"),
    paidAt: ts("paid_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("wallet_topups_pro").on(t.proId, t.createdAt),
    uniqueIndex("wallet_topups_provider_ref").on(t.provider, t.providerRef),
    uniqueIndex("wallet_topups_invoice").on(t.invoiceNumber),
    check("wallet_topups_country", sql`${t.country} in ('IN','US')`),
    check("wallet_topups_provider", sql`${t.provider} in ('razorpay','stripe')`),
    check("wallet_topups_status", sql`${t.status} in ('pending','paid','failed')`),
    check("wallet_topups_amount_nonneg", sql`${t.amountMinor} >= 0 and ${t.gstMinor} >= 0 and ${t.totalMinor} >= 0`),
  ],
);

// Per-financial-year sequential counter for GST invoice numbers. IN GST rules
// require gap-free sequential numbering within a financial year. Incremented
// atomically (INSERT ... ON CONFLICT DO UPDATE ... RETURNING) inside the same
// transaction that marks a top-up paid, so numbers are assigned in order.
export const invoiceCounters = pgTable("invoice_counters", {
  // Financial year, "YYYY-YY" (e.g. 2026-27).
  fy: text("fy").primaryKey(),
  // Last invoice sequence number issued for this FY (1-based once used).
  seq: integer("seq").notNull().default(0),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
