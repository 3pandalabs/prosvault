// Pure GST + invoice-number helpers for wallet top-ups. No env, no I/O, no
// gateway imports — unit-tested in test/gst.test.ts. All money is integer minor
// units (paise for INR, cents for USD); never a float.
//
// A lead-credit top-up is treated as a single taxable supply of the whole
// amount: the pro is charged amount + GST and credited `amountMinor` of lead
// credits, and the GST portion is the platform's tax collected (remitted to the
// government, invoiced with a sequential GST invoice number).

export type GstBreakdown = {
  /** Credits the pro receives (the taxable supply value). */
  amountMinor: number;
  /** Tax charged on top, = round(amountMinor * rateBps / 10000). */
  gstMinor: number;
  /** What the gateway actually collects from the pro. */
  totalMinor: number;
  /** Rate applied, basis points (1800 = 18%). Snapshotted on the top-up row. */
  rateBps: number;
};

/**
 * Compute the GST breakdown for a top-up. Integer math only:
 * gstMinor = round(amountMinor * rateBps / 10000), rounded half-up on the
 * positive integer product, so the same inputs always produce the same paise.
 */
export function computeGst(amountMinor: number, rateBps: number): GstBreakdown {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new Error(`invalid amountMinor: ${amountMinor}`);
  }
  if (!Number.isSafeInteger(rateBps) || rateBps < 0) {
    throw new Error(`invalid rateBps: ${rateBps}`);
  }
  // round half-up: (a*r + 5000) / 10000, floored. a*r is an exact integer for
  // the amounts we allow (< 1e8 minor * 1e4 bps = 1e12, well within 2^53).
  const gstMinor = Math.floor((amountMinor * rateBps + 5000) / 10000);
  return { amountMinor, gstMinor, totalMinor: amountMinor + gstMinor, rateBps };
}

/**
 * Indian financial year (April 1 – March 31) for a date, as "YYYY-YY"
 * (e.g. 2026-27). GST invoice numbers reset and run sequentially per FY.
 * Computed in IST so an invoice issued near midnight lands in the right year.
 */
export function financialYear(date: Date): string {
  // Shift to IST (UTC+5:30) before reading the calendar month/year.
  const ist = new Date(date.getTime() + (5 * 60 + 30) * 60_000);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth(); // 0 = Jan
  const start = m >= 3 ? y : y - 1; // FY starts in April (month index 3)
  const end = (start + 1) % 100;
  return `${start}-${String(end).padStart(2, "0")}`;
}

/**
 * Format a sequential GST invoice number: PREFIX/FY/NNNNNN, e.g.
 * "PV/2026-27/000042". `seq` is the per-FY counter (1-based); zero-padded to 6.
 */
export function formatInvoiceNumber(seq: number, fy: string, prefix = "PV"): string {
  if (!Number.isSafeInteger(seq) || seq < 1) throw new Error(`invalid invoice seq: ${seq}`);
  return `${prefix}/${fy}/${String(seq).padStart(6, "0")}`;
}
