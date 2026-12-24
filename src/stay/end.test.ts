import { describe, expect, it } from "vitest";
import { stayedByGroup, stayHeadline, tallies, yourSpan, type StayEndRound } from "./end";

// G2 v Cloud9 on Ascent: the seven rounds, what the real defender did, whether they came
const ASCENT: Omit<StayEndRound, "stay">[] = [
  { n: 2, group: 1, came: false, did: "stayed" }, { n: 3, group: 2, came: false, did: "stayed" },
  { n: 4, group: 1, came: false, did: "stayed" }, { n: 5, group: 1, came: false, did: "left" },
  { n: 8, group: 1, came: true, did: "stayed" }, { n: 11, group: 2, came: true, did: "stayed" },
  { n: 12, group: 2, came: true, did: "stayed" },
];
const play = (stays: Record<number, boolean>) => ASCENT.map((r) => ({ ...r, stay: stays[r.n] ?? false }));

describe("the two counts", () => {
  it("Cloud9 on Ascent: left and they came 0, stayed and nobody came 3", () => {
    const t = tallies(play({ 5: true, 12: true }));
    expect(t.real).toEqual({ leftCame: 0, stayedNone: 3 });
    expect(t.you).toEqual({ leftCame: 2, stayedNone: 1 });
  });
  it("a defender who died counts for neither", () => {
    const t = tallies([{ n: 1, group: 0, came: true, did: "died", stay: false }, { n: 2, group: 0, came: false, did: "died", stay: true }]);
    expect(t.real).toEqual({ leftCame: 0, stayedNone: 0 });
  });
});

describe("the headline: first case that fits", () => {
  it("one round only", () => {
    expect(stayHeadline([{ ...ASCENT[4], stay: false }])).toBe("You left. They came.");
    expect(stayHeadline([{ ...ASCENT[0], stay: true }])).toBe("You stayed. Nobody came.");
  });
  it("left every time, never left", () => {
    expect(stayHeadline(play({}))).toBe("You left every time.");
    expect(stayHeadline(play(Object.fromEntries(ASCENT.map((r) => [r.n, true]))))).toBe("You never left.");
  });
  it("left with three or more in mid, and they came", () => {
    expect(stayHeadline(play({ 5: true, 12: true }))).toBe("They had mid. You left.");
  });
  it("stayed more often as mid filled up", () => {
    // left every one-or-two round, stayed in every three-or-more round
    expect(stayHeadline(play({ 3: true, 11: true, 12: true }))).toBe("You looked at mid.");
  });
  it("anything else", () => {
    // stayed in the one-or-two rounds, left the three-or-more ones where nobody came
    expect(stayHeadline(play({ 2: true, 4: true, 5: true, 8: true, 11: true, 12: true }))).toBe("7 quiet sites. You left 1.");
  });
});

describe("yours, over every match on this device", () => {
  it("stayed by group, and no point for a group not played", () => {
    expect(stayedByGroup(play({ 5: true, 12: true }))).toEqual([[0, 0], [1, 4], [1, 3]]);
  });
  it("the span shows once there is more than one match", () => {
    expect(yourSpan(7, 1)).toBeNull();
    expect(yourSpan(19, 3)).toBe("You: 19 rounds, 3 matches");
  });
});
