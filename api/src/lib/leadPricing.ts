import { regionFor } from "./region.js";

// What unlocking one lead costs a pro, in minor units, in the lead's own
// currency. A category may override the regional default. Pure (no db/env).
export function leadPriceMinor(country: string | null | undefined, categoryOverrideMinor: number | null | undefined): number {
  if (typeof categoryOverrideMinor === "number" && categoryOverrideMinor >= 0) return categoryOverrideMinor;
  return regionFor(country).defaultLeadPriceMinor;
}
