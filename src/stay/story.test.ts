import { describe, expect, it } from "vitest";
import type { StayDrill } from "../types";
import { formatClock } from "../tape";
import { came, midWords, weigh, whatHappened, whoYouAre } from "./story";

// Ascent round 8, G2 v Cloud9: OXY alone on quiet B, one in mid; G2 planted B with 0:06 left, defused.
function round(over: Partial<StayDrill["stay"]> = {}, rest: Partial<StayDrill> = {}): StayDrill {
  return {
    attack: { id: "a", name: "G2 Esports" }, defend: { id: "d", name: "Cloud9" },
    freezeAt: 19.71, roundClock: 100, kills: [],
    plant: { t: 94.9, player: "p", site: "B", at: [0.2, 0.3] },
    outcome: { winner: "d", attackersWon: false, how: "defused", end: 128 },
    stay: {
      site: "B", here: 1, you: { id: "oxy", name: "OXY" }, mid: 1, group: 1, did: "stayed", at: 33.7,
      all: [28, 126], byMid: [[0, 10], [4, 38], [24, 78]], matches: 29, prosByMid: [[3, 15], [31, 54], [85, 111]], ...over,
    },
    ...rest,
  } as StayDrill;
}

describe("who you are", () => {
  it("alone, or one of several", () => {
    expect(whoYouAre(round())).toBe("You're OXY, alone on B");
    expect(whoYouAre(round({ you: { id: "x", name: "Xeppaa" }, here: 4, site: "A" }))).toBe("You're Xeppaa, one of 4 on A");
  });
  it("mid in words", () => {
    expect(midWords(0)).toBe("Nobody was in mid.");
    expect(midWords(1)).toBe("One was in mid.");
    expect(midWords(3)).toBe("Three were in mid.");
  });
});

describe("the one sentence: four cases", () => {
  // the One or two row on quiet B: 4 of 38 came (11%)
  it("left, under 20%: a fair risk", () => {
    expect(weigh(false, round())).toBe("One was in mid. Leaving was a fair risk: 34 of 38 times nobody came.");
  });
  it("stayed, under 20%: the careful choice", () => {
    expect(weigh(true, round())).toBe("One was in mid. Staying was the careful choice: 34 of 38 times nobody came.");
  });
  // the Three or more row: 24 of 78 (31%)
  it("left, 20% or more: a gamble", () => {
    expect(weigh(false, round({ mid: 3, group: 2 }))).toBe("Three were in mid. Leaving was a gamble: they came 24 times in 78.");
  });
  it("stayed, 20% or more: made sense", () => {
    expect(weigh(true, round({ mid: 4, group: 2 }))).toBe("Four were in mid. Staying made sense: they came 24 times in 78.");
  });
  it("exactly 20% counts as 20% or more", () => {
    expect(weigh(false, round({ byMid: [[0, 10], [10, 50], [24, 78]] }))).toBe("One was in mid. Leaving was a gamble: they came 10 times in 50.");
  });
  it("a row with fewer than 10 earlier rounds uses every quiet round of the site", () => {
    expect(weigh(false, round({ mid: 0, group: 0, byMid: [[0, 9], [4, 38], [24, 78]] })))
      .toBe("Nobody was in mid. B was quiet 126 times before this match. They came 28 times.");
  });
  it("never says safe, right, wrong or correct", () => {
    for (const stay of [true, false])
      for (const g of [0, 1, 2] as const)
        expect(weigh(stay, round({ group: g, mid: g * 2 }))).not.toMatch(/safe|right|wrong|correct/i);
  });
});

describe("what happened", () => {
  it("stayed, and the defenders defused", () => {
    expect(whatHappened(round())).toBe("OXY stayed. G2 planted B with 0:06 left, and Cloud9 defused it and won the round.");
    expect(came(round())).toBe(true);
  });
  it("left, and the attackers won", () => {
    const d = round({ did: "left" }, { plant: { t: 43, player: "p", site: "A", at: [0.7, 0.4] }, outcome: { winner: "a", attackersWon: true, how: "detonated", end: 90 } });
    expect(whatHappened(d)).toBe("OXY left. G2 planted A with 0:57 left, and won the round.");
    expect(came(d)).toBe(false);
  });
  it("killed before the 15 s were up", () => {
    const d = round({ did: "died" }, { kills: [{ t: 25.9, killer: "k", victim: "oxy", weapon: null, at: null }] });
    expect(whatHappened(d)).toBe("OXY was killed 6 s later. G2 planted B with 0:06 left, and Cloud9 defused it and won the round.");
  });
  it("says the plant time as the running clock shows it, never 0:00 with a minute left", () => {
    const at = (t: number) => whatHappened(round({}, { plant: { t, player: "p", site: "B", at: [0.2, 0.3] } }));
    expect(at(100 - 59.95)).toContain("with 1:00 left");
    expect(at(100 - 59.5)).toContain("with 1:00 left");
    expect(at(100 - 5.1)).toContain("with 0:06 left");
    expect(whatHappened(round({}, { roundClock: 140, plant: { t: 140 - 119.6, player: "p", site: "B", at: [0.2, 0.3] } }))).toContain("with 2:00 left");
    for (const t of [0, 12.34, 40.05, 40.5, 59.99, 70.01, 94.9, 99.96]) expect(at(t)).toContain(`with ${formatClock(100 - t)} left`);
  });
});
