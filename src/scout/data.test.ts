import { describe, expect, it } from "vitest";
import { bySide, label, seasonOf, shortYearDate, type ScoutIndex, leftOutWords, otherHalf, nightOn, operatorWords, pageFor, readAddress, sentence, stripTitle, tenths, topLine, whenLine, writeAddress, type Finding, type Team, expectWords, fiveMarks, keyOf } from "./data";

const f = (o: Partial<Finding>): Finding => ({
  side: "defender", player: "s0m", agent: "viper", ability: "toxic-screen", official: "Toxic Screen", place: "A Sewer",
  before: [23, 30], matches: 3, others: [0, 167], expect: 0.668, expectFrom: [520, 778], band: [0.7, 0.8], then: [10, 11],
  buy: [23, 23], median: -16.8, at: [0.5, 0.5], aim: null, spread: null, stacks: [], by: [], ...o,
});

describe("the words", () => {
  it("one sentence per ability, from the table", () => {
    expect(sentence(f({}))).toBe("s0m puts the smoke wall up from A Sewer");
    expect(sentence(f({ player: "skuba", ability: "alarmbot", official: "Alarmbot", place: "A Site" }))).toBe("skuba sets the alarmbot from A Site");
    expect(sentence(f({ ability: "owl-drone", official: "Owl Drone" }))).toBe("s0m flies the drone from A Sewer");
    expect(sentence(f({ ability: "new-thing", official: "New Thing" }))).toBe("s0m uses New Thing from A Sewer");
  });
  it("their spawn, only when they defend", () => {
    expect(sentence(f({ place: "Defender Side Spawn" }))).toBe("s0m puts the smoke wall up from their spawn");
    expect(sentence(f({ place: "Defender Side Spawn", side: "attacker" }))).toBe("s0m puts the smoke wall up from Defender Side Spawn");
  });
  it("labels and the strip's title carry the official name", () => {
    expect(label(f({}))).toBe("s0m, smoke wall");
    expect(stripTitle(f({}))).toBe("s0m, smoke wall (Toxic Screen) from A Sewer");
  });
  it("the game's own word for the trapwire", () => {
    expect(sentence(f({ player: "neT", ability: "trapwire", official: "Trapwire", place: "Mid Shops", side: "attacker" }))).toBe("neT sets the trapwire from Mid Shops");
    expect(label(f({ player: "neT", ability: "trapwire", official: "Trapwire" }))).toBe("neT, trapwire");
  });
  it("the strip names the game's word only when it differs from ours", () => {
    expect(stripTitle(f({ player: "skuba", ability: "alarmbot", official: "Alarmbot", place: "A Site" }))).toBe("skuba, alarmbot from A Site");
    expect(stripTitle(f({ player: "neT", ability: "trapwire", official: "Trapwire", place: "Mid Shops", side: "attacker" }))).toBe("neT, trapwire from Mid Shops");
    expect(stripTitle(f({ ability: "poison-cloud", official: "Poison Cloud", place: "B Site" }))).toBe("s0m, smoke orb (Poison Cloud) from B Site");
  });
  it("the small line: nobody else, before, as, around", () => {
    expect(whenLine(f({}))).toBe("Viper, and nobody else does");
    expect(whenLine(f({ others: [0, 50] }))).toBe("Viper, before the barriers drop");
    expect(whenLine(f({ others: [3, 148], buy: [2, 3] }))).toBe("Viper, before the barriers drop"); // exactly two thirds
    expect(whenLine(f({ others: [3, 148], buy: [1, 3], median: 2.4 }))).toBe("Viper, as the barriers drop");
    expect(whenLine(f({ others: [3, 148], buy: [0, 3], median: 15.2 }))).toBe("Viper, around 1:25");
    expect(whenLine(f({ others: [3, 148], buy: [0, 3], median: 47.6, agent: "kayo" }))).toBe("KAY/O, around 0:50");
  });
  it("Expect in tenths, half up", () => {
    expect([0.828, 0.668, 0.302, 0.35, 0.849, 0.85, null].map(tenths)).toEqual([8, 7, 3, 4, 8, 9, null]);
  });
  it("what was left out", () => {
    expect(leftOutWords(3, 1)).toBe("Left out: 3 weaker habits and 1 that most teams share.");
    expect(leftOutWords(0, 1)).toBe("Left out: 1 habit that most teams share.");
    expect(leftOutWords(1, 0)).toBe("Left out: 1 weaker habit.");
    expect(leftOutWords(0, 0)).toBe("");
  });
  it("the Operator's spots, earlier rounds only", () => {
    const s = (place: string, side: string, match = false) => ({ at: [0, 0] as [number, number], side, place, match });
    const spots = [...Array(4)].map(() => s("A Long", "A")).concat([...Array(4)].map(() => s("B Site", "B")), [...Array(4)].map(() => s("C Site", "C")),
      [s("A Lobby", "A"), s("A Main", "A"), s("C Mound", "C"), s("B Back", "B"), s("C Link", "C"), s("Mid Window", "Mid", true)]);
    expect(operatorWords(spots, "haven")).toBe("In 17 rounds on Haven: A Long 4, B Site 4, C Site 4 and 5 other spots.");
    expect(bySide(spots.filter((p) => !p.match))).toEqual([["A", 6], ["C", 6], ["B", 5]]);
  });
  it("the top line", () => {
    const p = { team: { id: "97", name: "NRG", slug: "nrg", full: "NRG" }, series: "1", date: "2025-08-29", opponent: "Cloud9" };
    expect(topLine(p, "79")).toBe("The night before Cloud9 v NRG, 29 August 2025");
    expect(topLine({ ...p, team: { id: "79", name: "Cloud9", slug: "cloud9", full: "Cloud9" }, opponent: "NRG" }, "79")).toBe("What NRG could know the night before, 29 August 2025");
    expect(topLine({ ...p, series: null, date: null, upTo: "2025-08-31" }, "79")).toBe("Every match so far, up to 31 August 2025");
    // on a phone the date is short, so the line keeps its arrow
    expect(topLine({ ...p, team: { id: "3429", name: "Cloud9 GC", slug: "cloud9-gc", full: "Cloud9 GC" }, opponent: "HIMMERS", date: "2026-09-02" }, "3429", true))
      .toBe("What HIMMERS could know the night before, 2 Sep 2026");
    expect(shortYearDate("2025-08-29")).toBe("29 Aug 2025");
  });
});

describe("addresses and pickers", () => {
  it("every state has an address", () => {
    const a = readAddress("?scout=nrg.haven.2843069&half=attacker&pick=op&win=1&shown=1");
    expect(a).toEqual({ team: "nrg", map: "haven", night: "2843069", half: "attacker", pick: "op", shown: true, win: 1 });
    expect(writeAddress(a)).toBe("?scout=nrg.haven.2843069&half=attacker&pick=op&win=1&shown=1");
    expect(readAddress("?scout")).toMatchObject({ team: "nrg", map: "haven", night: "2843069", pick: null });
    expect(readAddress("?scout=g2.haven.all&pick=2").pick).toBe(2);
  });
  it("a new map keeps the night when the team played it that night, else its latest", () => {
    const t: Team = { id: "1", name: "G2", slug: "g2", maps: { haven: [{ series: "5", date: "", opp: "", findings: 1 }], ascent: [{ series: "4", date: "", opp: "", findings: 0 }, { series: "5", date: "", opp: "", findings: 2 }], bind: [] } };
    expect(nightOn(t, "ascent", "5")).toBe("5");
    expect(nightOn(t, "ascent", "9")).toBe("5");
    expect(nightOn(t, "bind", "5")).toBe("all");
    expect(pageFor(t, "lotus", "5")).toBe("g2.ascent.5");
  });
});

describe("the five and Expect", () => {
  const five = [{ player: "a", agent: "sova" }, { player: "b", agent: "viper" }, { player: "c", agent: "?" }, { player: "d", agent: null }, { player: "e", agent: "omen" }];
  it("a line-up change: a new player and a new agent are marked, the rest are not", () => {
    const played = [{ player: "a", agent: "sova" }, { player: "b", agent: "harbor" }, { player: "c", agent: "jett" }, { player: "x", agent: "killjoy" }, { player: "e", agent: "omen" }];
    expect(fiveMarks({ five, played }, true).map((x) => x.mark)).toEqual(["", "agent", "agent", "new", ""]);
    expect(fiveMarks({ five, played }, false)).toEqual(five.map((x) => ({ ...x, mark: "" })));
  });
  it("two players on one agent: the tie shows as ?, and neither is guessed", () => {
    expect(fiveMarks({ five, played: null }, true).find((x) => x.player === "c")?.agent).toBe("?");
  });
  it("too early under 50 rounds; otherwise tenths, half up", () => {
    expect(expectWords(null)).toBe("too early");
    expect(expectWords(0.65)).toBe("7 in 10");
    expect(expectWords(0.6499)).toBe("6 in 10");
  });
});

describe("keyOf: Opponents remembers only a page that loaded", () => {
  const team = { id: "97", name: "NRG", slug: "nrg", full: "NRG" };
  it("names a loaded page by its own team, map and night", () => {
    expect(keyOf({ team, map: "haven", series: "2843069" })).toBe("nrg.haven.2843069");
    expect(keyOf({ team, map: "haven", series: null })).toBe("nrg.haven.all");
  });
  it("never matches an address that asked for something else (a missing page keeps the last good one)", () => {
    expect(keyOf({ team, map: "haven", series: "2843069" })).not.toBe("fnatic.haven.1");
  });
});

describe("a half with nothing in it points to the other", () => {
  const f = (side: "defender" | "attacker") => ({ side }) as Finding;
  it("names the other half's habits when this one has none", () => {
    expect(otherHalf([f("attacker"), f("attacker")], "defender")).toEqual({ half: "attacker", words: "2 habits when they attack" });
    expect(otherHalf([f("defender")], "attacker")).toEqual({ half: "defender", words: "1 habit when they defend" });
  });
  it("says nothing when this half has habits, or neither has", () => {
    expect(otherHalf([f("defender"), f("attacker")], "defender")).toBeNull();
    expect(otherHalf([], "attacker")).toBeNull();
  });
});

describe("two competitions", () => {
  const season = (comp: "vct" | "gc", slugs: string[]): ScoutIndex => ({ comp, focus: "", upTo: "", pages: 0, operatorSpot: null,
    honesty: { findings: 0, rounds: 0, said: 0, cameBack: 0, plain: 0, miss: 0 }, teams: slugs.map((slug) => ({ id: slug, name: slug, slug, maps: {} })) });
  const both = { seasons: [season("vct", ["cloud9", "nrg"]), season("gc", ["cloud9-gc", "3", "team-4557"])] };
  it("a page belongs to the competition its team is in", () => {
    expect(seasonOf(both, "nrg").comp).toBe("vct");
    expect(seasonOf(both, "cloud9-gc").comp).toBe("gc");
    expect(seasonOf(both, "3").comp).toBe("gc");
  });
  it("an unknown team, or no Game Changers data, is VCT", () => {
    expect(seasonOf(both, "nobody").comp).toBe("vct");
    expect(seasonOf({ seasons: [both.seasons[0]] }, "cloud9-gc").comp).toBe("vct");
  });
});
