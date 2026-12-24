import { describe, expect, it } from "vitest";
import { slideApart, stackChips, type ChipIn } from "./stacks";

const chip = (key: string, x: number, y: number, real = false, order = 0): ChipIn => ({ key, at: [x, y], real, order });

describe("stackChips: one chip, one round", () => {
  it("chips within 0.018 of a stack share it; farther ones start their own", () => {
    const s = stackChips([chip("a", 0.5, 0.5), chip("b", 0.51, 0.505), chip("c", 0.53, 0.5)]);
    expect(s.map((q) => q.chips.map((c) => c.key))).toEqual([["a", "b"], ["c"]]);
  });
  it("the real plant sits on top of its stack, whenever it arrived", () => {
    const s = stackChips([chip("real", 0.2, 0.2, true), chip("a", 0.2, 0.2), chip("b", 0.201, 0.2)]);
    expect(s).toHaveLength(1);
    expect(s[0].chips.map((c) => c.key)).toEqual(["a", "b", "real"]);
    expect(s[0].key).toBe("real"); // the stack keeps its first chip's key, so it never remounts
  });
});

describe("slideApart: tall stacks that would hide each other", () => {
  it("move sideways until both show", () => {
    const xs = slideApart([{ x: 100, y: 100, n: 6 }, { x: 104, y: 98, n: 4 }], 10, 4, 0.9);
    expect(Math.abs(xs[1] - xs[0])).toBeGreaterThanOrEqual(24 - 0.02);
    expect((xs[0] + xs[1]) / 2).toBeCloseTo(102, 5); // both move, about their middle
  });
  it("leave short stacks and stacks far apart where they are", () => {
    expect(slideApart([{ x: 100, y: 100, n: 1 }, { x: 104, y: 100, n: 2 }], 10, 4, 0.9)).toEqual([100, 104]);
    expect(slideApart([{ x: 100, y: 100, n: 6 }, { x: 104, y: 300, n: 6 }], 10, 4, 0.9)).toEqual([100, 104]);
  });
});
