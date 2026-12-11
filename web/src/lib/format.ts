// Mirror of the API's region money formatting (integer minor units → string).
export type Country = "IN" | "US";

const CFG: Record<Country, { symbol: string; locale: string; currency: string }> = {
  IN: { symbol: "₹", locale: "en-IN", currency: "INR" },
  US: { symbol: "$", locale: "en-US", currency: "USD" },
};

export function formatMinor(minor: number | null | undefined, country: Country = "IN"): string {
  if (minor == null) return "";
  const cfg = CFG[country] ?? CFG.IN;
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const body = frac === 0 ? whole.toLocaleString(cfg.locale) : `${whole.toLocaleString(cfg.locale)}.${String(frac).padStart(2, "0")}`;
  return `${neg ? "-" : ""}${cfg.symbol}${body}`;
}

/** A budget band like "₹500 – ₹1,500", "from ₹500", or "" when both null. */
export function budgetLabel(min: number | null, max: number | null, country: Country): string {
  if (min == null && max == null) return "";
  if (min != null && max != null) return `${formatMinor(min, country)} – ${formatMinor(max, country)}`;
  if (min != null) return `from ${formatMinor(min, country)}`;
  return `up to ${formatMinor(max, country)}`;
}

export function dialCode(country: Country): string {
  return country === "US" ? "+1" : "+91";
}
