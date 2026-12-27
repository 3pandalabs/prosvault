import type { LeadStatus, QuoteStatus, RequestStatus, Verification } from "./types";

type Tone = "good" | "warn" | "bad" | "info" | "accent";

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "info" },
  matched: { label: "Matched", tone: "good" },
  closed: { label: "Closed", tone: "accent" },
  expired: { label: "Expired", tone: "bad" },
};

export const QUOTE_STATUS: Record<QuoteStatus, { label: string; tone: Tone }> = {
  sent: { label: "Sent", tone: "info" },
  accepted: { label: "Accepted", tone: "good" },
  declined: { label: "Declined", tone: "bad" },
  withdrawn: { label: "Withdrawn", tone: "warn" },
};

export const LEAD_STATUS: Record<LeadStatus, { label: string; tone: Tone }> = {
  available: { label: "New lead", tone: "accent" },
  unlocked: { label: "Unlocked", tone: "good" },
  passed: { label: "Passed", tone: "warn" },
  expired: { label: "Expired", tone: "bad" },
};

export const VERIFICATION: Record<Verification, { label: string; tone: Tone }> = {
  unverified: { label: "Not verified", tone: "warn" },
  pending: { label: "Verification pending", tone: "info" },
  verified: { label: "Verified", tone: "good" },
  rejected: { label: "Verification rejected", tone: "bad" },
};

/** The one-line money message, same as the web (web/src/lib/terms.ts). */
export const FREE_LINE = "Free for customers and pros. Pay your pro directly. ProsVault takes no cut.";
