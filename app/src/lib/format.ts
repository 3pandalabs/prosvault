// Money + date formatting for the app. Mirrors web/src/lib/format.ts (and the
// API's lib/region.ts): integer minor units (paise for INR, cents for USD — both
// 1/100) render in the country's currency. No React Native imports here.

import type { Country, Timing } from "./types";

const CFG: Record<Country, { symbol: string; locale: string }> = {
  IN: { symbol: "₹", locale: "en-IN" },
  US: { symbol: "$", locale: "en-US" },
};

/** Integer minor units → "₹1,200" / "$12.50". Empty string for null/undefined. */
export function formatMinor(minor: number | null | undefined, country: Country = "IN"): string {
  if (minor == null || Number.isNaN(minor)) return "";
  const cfg = CFG[country] ?? CFG.IN;
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const body =
    frac === 0 ? whole.toLocaleString(cfg.locale) : `${whole.toLocaleString(cfg.locale)}.${String(frac).padStart(2, "0")}`;
  return `${neg ? "-" : ""}${cfg.symbol}${body}`;
}

/** A budget band like "₹500 – ₹1,500", "from ₹500", "up to ₹1,500", or "" when both null. */
export function budgetLabel(min: number | null | undefined, max: number | null | undefined, country: Country): string {
  const lo = min ?? null;
  const hi = max ?? null;
  if (lo == null && hi == null) return "";
  if (lo != null && hi != null) return `${formatMinor(lo, country)} – ${formatMinor(hi, country)}`;
  if (lo != null) return `from ${formatMinor(lo, country)}`;
  return `up to ${formatMinor(hi, country)}`;
}

/** Bare currency symbol for the country, for labels like "Budget (₹)". */
export function currencySymbol(country: Country = "IN"): string {
  return CFG[country]?.symbol ?? CFG.IN.symbol;
}

export function dialCode(country: Country): string {
  return country === "US" ? "+1" : "+91";
}

/** "350" / "12.50" typed by a user → integer minor units, or null if invalid. */
export function amountToMinor(input: string): number | null {
  const s = input.replace(/[₹$,\s]/g, "");
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export const TIMING_LABEL: Record<Timing, string> = {
  urgent: "Urgent",
  within_week: "Within a week",
  flexible: "Flexible",
};

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sun 3 Nov 2026" in the device's local zone. */
export function formatDate(iso: string | Date | null | undefined): string {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Compact list timestamp: "10:05 AM" today, "Mon 3 Nov" this year, else "3 Nov 2025". */
export function formatWhen(iso: string | Date | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "";
  const time = () => {
    const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
    return `${h}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "AM" : "PM"}`;
  };
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
    return time();
  }
  if (d.getFullYear() === now.getFullYear()) return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function titleCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
}
