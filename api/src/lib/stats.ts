// Pure helpers for the admin stats endpoint (routes/admin.ts GET /admin/stats).
// Kept free of db/env imports so they stay unit-testable without any environment.

/** Coerce a pg aggregate (bigint comes back as a string, null for empty sums) to a number. */
export function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * A rate in [0, 1], rounded to 4 decimal places. Returns 0 when the denominator
 * is 0 (e.g. no requests yet) so the UI never shows NaN or Infinity.
 */
export function ratio(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 10_000) / 10_000;
}
