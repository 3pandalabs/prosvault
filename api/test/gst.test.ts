import { describe, expect, it } from "vitest";
import { computeGst, financialYear, formatInvoiceNumber } from "../src/payments/gst.js";

describe("computeGst", () => {
  it("adds 18% GST on top of the amount (IN default)", () => {
    expect(computeGst(10_000, 1800)).toEqual({ amountMinor: 10_000, gstMinor: 1_800, totalMinor: 11_800, rateBps: 1800 });
  });

  it("charges nothing extra at rate 0 (US top-ups)", () => {
    expect(computeGst(5_000, 0)).toEqual({ amountMinor: 5_000, gstMinor: 0, totalMinor: 5_000, rateBps: 0 });
  });

  it("rounds GST half-up on the exact integer product", () => {
    // 2 * 2500 / 10000 = 0.5 -> rounds up to 1
    expect(computeGst(2, 2500).gstMinor).toBe(1);
    // 10001 * 1800 / 10000 = 1800.18 -> 1800
    expect(computeGst(10_001, 1800).gstMinor).toBe(1800);
    // 10050 * 1800 / 10000 = 1809 exactly
    expect(computeGst(10_050, 1800).gstMinor).toBe(1809);
  });

  it("keeps total = amount + gst and stays integer", () => {
    const b = computeGst(12_345, 1800);
    expect(b.totalMinor).toBe(b.amountMinor + b.gstMinor);
    expect(Number.isInteger(b.gstMinor)).toBe(true);
  });

  it("rejects negative or non-integer inputs", () => {
    expect(() => computeGst(-1, 1800)).toThrow();
    expect(() => computeGst(100.5, 1800)).toThrow();
    expect(() => computeGst(100, -5)).toThrow();
  });
});

describe("financialYear (IN April–March, IST)", () => {
  it("April 1 starts a new FY", () => {
    expect(financialYear(new Date("2026-04-01T06:00:00Z"))).toBe("2026-27");
  });
  it("March 31 is still the previous FY", () => {
    expect(financialYear(new Date("2026-03-31T06:00:00Z"))).toBe("2025-26");
  });
  it("January falls in the FY that began the previous April", () => {
    expect(financialYear(new Date("2027-01-15T06:00:00Z"))).toBe("2026-27");
  });
  it("uses IST for the midnight boundary", () => {
    // 2026-03-31T19:00Z = 2026-04-01 00:30 IST -> new FY
    expect(financialYear(new Date("2026-03-31T19:00:00Z"))).toBe("2026-27");
    // 2026-03-31T18:00Z = 2026-03-31 23:30 IST -> old FY
    expect(financialYear(new Date("2026-03-31T18:00:00Z"))).toBe("2025-26");
  });
});

describe("formatInvoiceNumber", () => {
  it("zero-pads to 6 digits with the default prefix", () => {
    expect(formatInvoiceNumber(42, "2026-27")).toBe("PV/2026-27/000042");
    expect(formatInvoiceNumber(1, "2026-27")).toBe("PV/2026-27/000001");
  });
  it("honours a custom prefix", () => {
    expect(formatInvoiceNumber(7, "2026-27", "PVUS")).toBe("PVUS/2026-27/000007");
  });
  it("rejects a non-positive sequence", () => {
    expect(() => formatInvoiceNumber(0, "2026-27")).toThrow();
  });
});
