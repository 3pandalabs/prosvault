// Pure webhook-signature verification. No env, no network — the raw request body
// and the secret are passed in, so these are unit-tested in test/signatures.test.ts.
// Keep every gateway detail (header names, HMAC shape) in payments/*; routes just
// call these with the bytes they received.

import { createHmac, timingSafeEqual } from "node:crypto";

/** Constant-time compare of two hex strings (false on any length/format diff). */
function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let ab: Buffer;
  let bb: Buffer;
  try {
    ab = Buffer.from(a, "hex");
    bb = Buffer.from(b, "hex");
  } catch {
    return false;
  }
  if (ab.length !== bb.length || ab.length === 0) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Razorpay webhook: signature = HMAC-SHA256(rawBody, webhookSecret) in hex,
 * sent as the `x-razorpay-signature` header. Verify against the RAW bytes.
 */
export function verifyRazorpaySignature(rawBody: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  return safeEqualHex(expected, signature.trim());
}

export type StripeSigHeader = { timestamp: number; signatures: string[] };

/**
 * Parse a `Stripe-Signature` header: `t=1700000000,v1=abc...,v1=def...`.
 * Returns the timestamp (seconds) and all v1 signatures. timestamp = NaN when
 * absent/malformed.
 */
export function parseStripeSigHeader(header: string): StripeSigHeader {
  let timestamp = Number.NaN;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t") timestamp = Number.parseInt(v, 10);
    else if (k === "v1") signatures.push(v);
  }
  return { timestamp, signatures };
}

/**
 * Stripe webhook: signedPayload = `${t}.${rawBody}`, expected =
 * HMAC-SHA256(signedPayload, webhookSecret) in hex, matched against any v1 in
 * the `Stripe-Signature` header. The timestamp must be within `toleranceSec`
 * of now (replay protection). `nowMs` is injectable for tests.
 */
export function verifyStripeSignature(
  rawBody: string,
  header: string,
  secret: string,
  opts: { toleranceSec?: number; nowMs?: number } = {},
): boolean {
  if (!secret || !header) return false;
  const { toleranceSec = 300, nowMs = Date.now() } = opts;
  const { timestamp, signatures } = parseStripeSigHeader(header);
  if (!Number.isFinite(timestamp) || signatures.length === 0) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - timestamp) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
  return signatures.some((s) => safeEqualHex(expected, s));
}
