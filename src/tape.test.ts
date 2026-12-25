import { describe, expect, it } from "vitest";
import { clockAt, deathTime, formatClock, positionAt, sitesOf, total, trailUntil } from "./tape";

const track: [number, number, number][] = [
  [0, 0, 0],
  [2, 1, 0],
  [4, 1, 1],
];

describe("positionAt", () => {
  it("interpolates between samples", () => {
    expect(positionAt(track, 1)).toEqual([0.5, 0]);
    expect(positionAt(track, 3)).toEqual([1, 0.5]);
  });
  it("holds the first and last sample outside the track", () => {
    expect(positionAt(track, -1)).toEqual([0, 0]);
    expect(positionAt(track, 99)).toEqual([1, 1]);
  });
  it("returns null for an empty track", () => {
    expect(positionAt([], 1)).toBeNull();
  });
});

describe("trailUntil", () => {
  it("keeps samples up to t and ends at the interpolated point", () => {
    expect(trailUntil(track, 3)).toEqual([
      [0, 0],
      [1, 0],
      [1, 0.5],
    ]);
  });
});

describe("deathTime", () => {
  const kills = [
    { t: 10, killer: "a", victim: "b", weapon: null, at: null },
    { t: 20, killer: "b", victim: "a", weapon: null, at: null },
  ];
  it("finds the first death of a player", () => {
    expect(deathTime(kills, "b")).toBe(10);
    expect(deathTime(kills, "c")).toBeNull();
  });
});

describe("clockAt", () => {
  const plant = { t: 78.9 };
  it("counts the round clock down from 1:40 before the plant", () => {
    expect(clockAt(0, 100, plant)).toEqual({ kind: "round", seconds: 100 });
    expect(clockAt(25, 100, plant)).toEqual({ kind: "round", seconds: 75 });
  });
  it("switches to the 45 s spike timer after the plant", () => {
    expect(clockAt(80, 100, plant)).toEqual({ kind: "spike", seconds: 43.9 });
    expect(clockAt(200, 100, plant)).toEqual({ kind: "spike", seconds: 0 });
  });
});

describe("counts", () => {
  it("totals and orders sites", () => {
    expect(total({ B: 29, A: 14 })).toBe(43);
    expect(sitesOf({ B: 29, A: 14 })).toEqual(["A", "B"]);
  });
});

describe("formatClock rounding", () => {
  it("rounds up to the next whole second, so a minute and a bit less is 1:00", () => {
    expect(formatClock(59.95)).toBe("1:00");
    expect(formatClock(59.5)).toBe("1:00");
    expect(formatClock(119.6)).toBe("2:00");
  });
  it("reads a stop at 19.98 s the same as the running clock does (1:20, not 1:21)", () => {
    expect(formatClock(100 - 19.98)).toBe("1:20");
    expect(formatClock(clockAt(19.98, 100, null).seconds)).toBe("1:20");
  });
});
