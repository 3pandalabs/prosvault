import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseStripeSigHeader, verifyRazorpaySignature, verifyStripeSignature } from "../src/payments/signatures.js";

const hmacHex = (data: string, secret: string) => createHmac("sha256", secret).update(data, "utf8").digest("hex");

describe("verifyRazorpaySignature", () => {
  const secret = "whsec_razorpay_test";
  const body = '{"event":"payment.captured","payload":{"payment":{"entity":{"notes":{"topupId":"abc"}}}}}';

  it("accepts a correct HMAC over the raw body", () => {
    expect(verifyRazorpaySignature(body, hmacHex(body, secret), secret)).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyRazorpaySignature(body + " ", hmacHex(body, secret), secret)).toBe(false);
  });
  it("rejects a wrong signature", () => {
    expect(verifyRazorpaySignature(body, hmacHex(body, "other"), secret)).toBe(false);
  });
  it("rejects when secret or signature is empty", () => {
    expect(verifyRazorpaySignature(body, hmacHex(body, secret), "")).toBe(false);
    expect(verifyRazorpaySignature(body, "", secret)).toBe(false);
  });
});

describe("parseStripeSigHeader", () => {
  it("extracts the timestamp and all v1 signatures", () => {
    expect(parseStripeSigHeader("t=1700000000,v1=aaa,v1=bbb")).toEqual({ timestamp: 1700000000, signatures: ["aaa", "bbb"] });
  });
  it("tolerates unknown schemes and whitespace", () => {
    expect(parseStripeSigHeader("t=5, v0=skip , v1=ccc")).toEqual({ timestamp: 5, signatures: ["ccc"] });
  });
  it("reports NaN timestamp and no signatures when absent", () => {
    const r = parseStripeSigHeader("garbage");
    expect(Number.isNaN(r.timestamp)).toBe(true);
    expect(r.signatures).toEqual([]);
  });
});

describe("verifyStripeSignature", () => {
  const secret = "whsec_stripe_test";
  const body = '{"type":"checkout.session.completed","data":{"object":{"payment_status":"paid"}}}';
  const t = 1_700_000_000;
  const header = (ts: number, sig: string) => `t=${ts},v1=${sig}`;
  const validSig = hmacHex(`${t}.${body}`, secret);

  it("accepts a correct signature within tolerance", () => {
    expect(verifyStripeSignature(body, header(t, validSig), secret, { nowMs: t * 1000 })).toBe(true);
  });
  it("accepts when at least one v1 matches", () => {
    const multi = `t=${t},v1=deadbeef,v1=${validSig}`;
    expect(verifyStripeSignature(body, multi, secret, { nowMs: t * 1000 })).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyStripeSignature(body + "x", header(t, validSig), secret, { nowMs: t * 1000 })).toBe(false);
  });
  it("rejects a stale timestamp outside tolerance", () => {
    expect(verifyStripeSignature(body, header(t, validSig), secret, { nowMs: (t + 1000) * 1000 })).toBe(false);
  });
  it("rejects a missing v1 or empty secret", () => {
    expect(verifyStripeSignature(body, `t=${t}`, secret, { nowMs: t * 1000 })).toBe(false);
    expect(verifyStripeSignature(body, header(t, validSig), "", { nowMs: t * 1000 })).toBe(false);
  });
});
