import { describe, expect, it } from "vitest";
import { num, ratio } from "../src/lib/stats.js";

describe("num", () => {
  it("coerces pg bigint strings and nulls", () => {
    expect(num("12345")).toBe(12345);
    expect(num(null)).toBe(0);
    expect(num(undefined)).toBe(0);
    expect(num(42)).toBe(42);
  });
  it("falls back to 0 for non-numeric input", () => {
    expect(num("abc")).toBe(0);
  });
});

describe("ratio", () => {
  it("returns a fraction rounded to 4 dp", () => {
    expect(ratio(1, 3)).toBe(0.3333);
    expect(ratio(1, 2)).toBe(0.5);
    expect(ratio(3, 4)).toBe(0.75);
  });
  it("returns 0 when the denominator is 0 (no divide-by-zero)", () => {
    expect(ratio(0, 0)).toBe(0);
    expect(ratio(5, 0)).toBe(0);
  });
  it("handles a full rate", () => {
    expect(ratio(10, 10)).toBe(1);
  });
});
