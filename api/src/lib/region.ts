// Regional configuration derived from a user's `country`. ProsVault has no
// "society": a user lives in exactly one country (set at signup from their phone
// dial code / explicit choice), and a job request inherits the poster's country.
// Everything region-specific (currency, payment rail, phone dial code, lead
// pricing, timezone) resolves from here so the rest of the code branches on a
// config, never on a hard-coded "IN". See infra/regional-support.md.

export const COUNTRIES = ["IN", "US"] as const;

export type Country = (typeof COUNTRIES)[number];

export function isCountry(x: unknown): x is Country {
  return x === "IN" || x === "US";
}

export interface RegionConfig {
  country: Country;
  currency: "INR" | "USD";
  currencySymbol: "₹" | "$";
  locale: "en-IN" | "en-US";
  /** Which no-custody payout rail a pro uses to be paid by the customer. */
  paymentRail: "upi" | "us_p2p";
  dialCode: "+91" | "+1";
  /** Validates a local phone number (national part, digits only, no dial code). */
  phoneNationalRe: RegExp;
  /** Fallback IANA zone when a user has no explicit `timezone`. */
  defaultTimezone: string;
  /**
   * Default price a pro pays to unlock one lead, in minor units (paise for INR,
   * cents for USD — both 1/100). Only charged when PAYMENTS_ENABLED; a category
   * may override via categories.lead_price_minor. IN ₹30, US $3.
   */
  defaultLeadPriceMinor: number;
  /** Minimum wallet top-up, in minor units. IN ₹100, US $10. */
  minTopupMinor: number;
}

const CONFIGS: Record<Country, RegionConfig> = {
  IN: {
    country: "IN",
    currency: "INR",
    currencySymbol: "₹",
    locale: "en-IN",
    paymentRail: "upi",
    dialCode: "+91",
    phoneNationalRe: /^[6-9]\d{9}$/,
    defaultTimezone: "Asia/Kolkata",
    defaultLeadPriceMinor: 3_000, // ₹30
    minTopupMinor: 10_000, // ₹100
  },
  US: {
    country: "US",
    currency: "USD",
    currencySymbol: "$",
    locale: "en-US",
    paymentRail: "us_p2p",
    dialCode: "+1",
    phoneNationalRe: /^\d{10}$/,
    defaultTimezone: "America/New_York",
    defaultLeadPriceMinor: 300, // $3
    minTopupMinor: 1_000, // $10
  },
};

/** Resolve the config for a country, defaulting to IN for unknown/legacy values. */
export function regionFor(country: string | null | undefined): RegionConfig {
  return isCountry(country) ? CONFIGS[country] : CONFIGS.IN;
}

/** How a pro is told the customer will pay them: "via UPI" (IN) or "via your payment app" (US). */
export function payPhrase(country: string | null | undefined): string {
  return regionFor(country).paymentRail === "upi" ? "via UPI" : "via your payment app";
}

/** Effective timezone for a user: their explicit `timezone`, else the country default. */
export function userTimezone(u: { country?: string | null; timezone?: string | null }): string {
  return u.timezone || regionFor(u.country).defaultTimezone;
}

/**
 * Format integer minor units (paise for INR, cents for USD — both 1/100) as a
 * currency string for the given country. Integer arithmetic only; no float rounding.
 */
export function formatMinor(minor: number, country: string | null | undefined): string {
  if (!Number.isSafeInteger(minor)) throw new Error(`invalid minor amount: ${minor}`);
  const cfg = regionFor(country);
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const body =
    frac === 0
      ? whole.toLocaleString(cfg.locale)
      : `${whole.toLocaleString(cfg.locale)}.${String(frac).padStart(2, "0")}`;
  return `${neg ? "-" : ""}${cfg.currencySymbol}${body}`;
}
