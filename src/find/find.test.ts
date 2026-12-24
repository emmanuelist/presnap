import { describe, expect, it } from "vitest";
import type { Finding } from "../scout/data";
import { askWords, answerWords, endWords, loadGuesses, metres, offWords, questions, saveGuesses } from "./find";

const f = (o: Partial<Finding>): Finding => ({
  side: "defender", player: "s0m", agent: "viper", ability: "toxic-screen", official: "Toxic Screen", place: "A Sewer",
  before: [23, 30], matches: 3, others: [0, 120], expect: 0.7, expectFrom: [0, 0], band: [0, 0], then: null,
  buy: [0, 0], median: 10, at: [0.5, 0.5], aim: null, spread: null, stacks: [], by: [], ...o,
});

describe("the rehearsal's words", () => {
  it("asks where, with the verb turned round", () => {
    expect(askWords(f({}))).toBe("Where does s0m put the smoke wall up from?");
    expect(askWords(f({ player: "skuba", ability: "alarmbot", place: "A Site" }))).toBe("Where does skuba set the alarmbot from?");
    expect(askWords(f({ ability: "poison-cloud" }))).toBe("Where does s0m throw the smoke orb from?");
    expect(askWords(f({ player: "Ethan", ability: "flashpoint" }))).toBe("Where does Ethan flash from?");
    expect(askWords(f({ ability: "something-new", official: "New Thing" }))).toBe("Where does s0m use New Thing from?");
  });
  it("answers with the count, Expect, and nobody else only when that holds", () => {
    expect(answerWords(f({}))).toBe("s0m puts it up from A Sewer, 23 of 30 rounds. Expect 7 in 10. Nobody else puts it there.");
    expect(answerWords(f({ ability: "poison-cloud", place: "B Site", before: [24, 30], others: [5, 200], expect: 0.8 })))
      .toBe("s0m throws it from B Site, 24 of 30 rounds. Expect 8 in 10.");
    expect(answerWords(f({ player: "Ethan", ability: "flashpoint", others: [0, 80] }))).toBe("Ethan flashes from A Sewer, 23 of 30 rounds. Expect 7 in 10. Nobody else flashes from there.");
    // too few other rounds to say nobody else does
    expect(answerWords(f({ others: [0, 40] }))).not.toContain("Nobody else");
  });
  it("says too early rather than a number it doesn't have", () => {
    expect(answerWords(f({ expect: null }))).toBe("s0m puts it up from A Sewer, 23 of 30 rounds. Too early to say what to expect. Nobody else puts it there.");
  });
  it("a defender's spawn reads as their spawn", () => {
    expect(answerWords(f({ place: "Defender Side Spawn", others: [3, 90] }))).toBe("s0m puts it up from their spawn, 23 of 30 rounds. Expect 7 in 10.");
  });
});

describe("distance and the end", () => {
  it("measures metres on the ground: 100 units to a metre", () => {
    // Haven: 0.000075 map widths per unit, so 0.0075 of the map is 100 units, 1 m
    expect(metres([0.5, 0.5], [0.5 + 0.0075 * 15, 0.5], 0.000075)).toBe(15);
    expect(metres([0.2, 0.2], [0.2 + 0.0045, 0.2 + 0.006], 0.000075)).toBe(1);
  });
  it("is spot on at 5 m or less", () => {
    expect(offWords(5)).toBe("Spot on");
    expect(offWords(6)).toBe("6 m off");
  });
  it("counts what you knew", () => {
    expect(endWords(1, 3)).toBe("You knew one of three.");
    expect(endWords(0, 3)).toBe("You knew none of three.");
    expect(endWords(3, 3)).toBe("You knew all three.");
    expect(endWords(1, 1)).toBe("You knew it.");
    expect(endWords(0, 1)).toBe("You didn't know it.");
    expect(endWords(2, 12)).toBe("You knew 2 of 12.");
  });
});

describe("questions", () => {
  it("are the page's findings, both halves, strongest first; too early last", () => {
    const qs = questions([
      f({ ability: "alarmbot", expect: 0.3 }),
      f({ ability: "a", side: "attacker", expect: 0.8, before: [10, 20] }),
      f({ ability: "b", expect: null }),
      f({ ability: "c", expect: 0.8, before: [24, 30] }),
    ]);
    expect(qs.map((q) => q.ability)).toEqual(["c", "a", "alarmbot", "b"]);
  });
});

describe("guesses stay on the device", () => {
  it("round-trips, and survives junk", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    saveGuesses("nrg.haven.1", [[0.1, 0.2], null], store);
    expect(loadGuesses("nrg.haven.1", 2, store)).toEqual([[0.1, 0.2], null]);
    m.set("presnap:find:nrg.haven.1", "{oops");
    expect(loadGuesses("nrg.haven.1", 2, store)).toEqual([null, null]);
    // a page whose findings changed since: the old guesses no longer fit
    saveGuesses("nrg.haven.1", [[0.1, 0.2]], store);
    expect(loadGuesses("nrg.haven.1", 2, store)).toEqual([null, null]);
  });
});
