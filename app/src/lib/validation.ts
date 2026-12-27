import type { Country } from "./types";

export function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

// Dial codes we serve (dual-country, infra/regional-support.md). Phone is entered
// at signup before anything else, so the user picks the country; we store E.164.
export const DIAL = {
  IN: { code: "+91", national: /^[6-9]\d{9}$/, placeholder: "10-digit mobile" },
  US: { code: "+1", national: /^\d{10}$/, placeholder: "10-digit number" },
} as const;

export function dialCode(country: Country): string {
  return DIAL[country].code;
}

/** Are these national digits valid for the country? */
export function isValidNationalPhone(country: Country, national: string): boolean {
  return DIAL[country].national.test(national.replace(/[\s-]/g, ""));
}

/** National digits + country → E.164 ("+91XXXXXXXXXX" / "+1XXXXXXXXXX"), or null if invalid. */
export function normalisePhone(v: string, country: Country): string | null {
  const digits = v.replace(/\D/g, "").replace(/^(91|1)(?=\d{10}$)/, "");
  return isValidNationalPhone(country, digits) ? `${DIAL[country].code}${digits}` : null;
}

/** Split a stored E.164 phone back into { country, national } for display/editing. */
export function splitPhone(phone: string): { country: Country; national: string } {
  const p = phone.trim();
  if (p.startsWith("+91")) return { country: "IN", national: p.slice(3) };
  if (p.startsWith("+1")) return { country: "US", national: p.slice(2) };
  return { country: "IN", national: p.replace(/^\+/, "") };
}
