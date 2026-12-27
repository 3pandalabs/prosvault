// Small copy helpers. ProsVault's user-facing nouns are the same in both
// markets (pro, job, quote); only currency and phone format differ (that lives in
// format.ts + the API). Kept as a module so copy has one home.
export const TERMS = {
  pro: "pro",
  proPlural: "pros",
  job: "job",
  quote: "quote",
  tagline: "Hire trusted local pros",
  /** The one-line money message. Reuse it as is. */
  free: "Free for customers and pros. Pay your pro directly. ProsVault takes no cut.",
} as const;
