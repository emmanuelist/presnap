import { describe, expect, it } from "vitest";
import { cellAlpha, knownQuiet, parseQuiet } from "./QuietPage";

describe("the quiet table", () => {
  it("cell colour strength is min(0.62, 0.03 + 1.4 × share)", () => {
    expect(cellAlpha(0)).toBeCloseTo(0.03);
    expect(cellAlpha(41 / 136)).toBeCloseTo(0.03 + 1.4 * (41 / 136));
    expect(cellAlpha(69 / 163)).toBe(0.62);
  });
  it("?quiet=ascent-A picks that cell; an unknown one falls back to a real cell", () => {
    const t = { ascent: { A: {}, B: {} }, abyss: { A: {}, B: {} } };
    expect(parseQuiet("?quiet=ascent-B", t)).toEqual(["ascent", "B"]);
    expect(parseQuiet("?quiet=ascent-C", t)).toEqual(["abyss", "A"]);
    expect(parseQuiet("", t)).toEqual(["abyss", "A"]);
  });
});

describe("knownQuiet: an address the demo doesn't hold says so", () => {
  const table = { ascent: { A: {}, B: {} }, lotus: { A: {}, B: {}, C: {} } } as unknown as Parameters<typeof knownQuiet>[1];
  it("knows a map and site, and the navigation's empty ?quiet=", () => {
    expect(knownQuiet("?quiet=lotus-C", table)).toBe(true);
    expect(knownQuiet("?quiet=", table)).toBe(true);
  });
  it("does not know a map or site that isn't there", () => {
    expect(knownQuiet("?quiet=nope-A", table)).toBe(false);
    expect(knownQuiet("?quiet=ascent-C", table)).toBe(false);
  });
});
