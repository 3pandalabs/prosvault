// Small copy helpers. ProsVault's user-facing nouns are the same in both
// markets (pro, job, quote); only currency/phone/payment wording differs (that
// lives in format.ts + the API). Kept as a module so copy has one home.
export const TERMS = {
  pro: "pro",
  proPlural: "pros",
  job: "job",
  quote: "quote",
  tagline: "Hire trusted local pros",
} as const;
