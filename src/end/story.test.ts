import { describe, expect, it } from "vitest";
import { formatClock } from "../tape";
import { aside, comparison, countSite, headline, heroIndex, mapPoint, type EndRound, type QuietTable } from "./story";

const R = (n: number, site: "A" | "B" | "C", quiet: ("A" | "B" | "C")[], extra: Partial<EndRound> = {}): EndRound => ({
  n, site, quiet, defenders: {}, score: { attack: 5, defend: 5 }, plantLeft: 30, how: "detonated", attackersWon: true,
  footage: { site, agree: 7, of: 7 }, ...extra,
});
const ctx = { mapName: "Ascent", attack: "G2", defend: "Cloud9", siteCount: 2, mapOrder: ["A", "B"] as ("A" | "B")[], share: () => 0.245 };

describe("the large round", () => {
  it("is the last hit", () => expect(heroIndex([R(1, "B", ["B"]), R(2, "A", ["B"]), R(3, "B", ["B"]), R(4, "A", [])])).toBe(2));
  it("else the last round with a quiet side", () => expect(heroIndex([R(1, "B", ["A"]), R(2, "A", ["B"]), R(3, "A", [])])).toBe(1));
  it("else the last round", () => expect(heroIndex([R(1, "B", []), R(2, "A", [])])).toBe(1));
});

describe("two quiet sites: count the one with more defenders", () => {
  it("more defenders wins", () => expect(countSite(R(1, "A", ["A", "C"], { defenders: { A: ["x"], C: ["y", "z"] } }), ["A", "B", "C"])).toBe("C"));
  it("a tie goes to the site planted, then map order", () => {
    expect(countSite(R(1, "C", ["A", "C"], { defenders: { A: ["x"], C: ["y"] } }), ["A", "B", "C"])).toBe("C");
    expect(countSite(R(1, "B", ["A", "C"]), ["A", "B", "C"])).toBe("A");
  });
});

describe("the headline", () => {
  it("one hit", () => expect(headline([R(2, "B", ["B"]), R(3, "A", ["B"])], 2)).toBe("B was quiet. They planted B."));
  it("two hits", () => expect(headline([R(2, "B", ["B"]), R(3, "A", ["A"]), R(4, "A", ["B"])], 2)).toBe("They hit the quiet side twice."));
  it("no hit, a quiet side every round, two sites", () => expect(headline([R(1, "B", ["A"]), R(2, "A", ["B"])], 2)).toBe("One side was quiet. Every time."));
  it("no hit, a quiet side every round, three sites", () => expect(headline([R(1, "B", ["A"]), R(2, "A", ["C"])], 3)).toBe("The quiet sites stayed quiet."));
  it("no hit, two rounds with a quiet side", () => expect(headline([R(1, "B", ["A"]), R(2, "A", ["B"]), R(3, "A", [])], 2)).toBe("The quiet side stayed quiet."));
  it("no quiet side at all: what the footage read", () => {
    const rs = [R(1, "B", []), R(2, "A", [], { footage: { site: "B", agree: 6, of: 7 } }), R(3, "A", []), R(4, "B", [])];
    expect(headline(rs, 2)).toBe("The footage read 3 of 4.");
  });
  it("a one-round session never says every time", () => expect(headline([R(1, "B", ["A"])], 2)).toBe("The footage read 1 of 1."));
});

describe("the text beside it", () => {
  it("Split: no hit, three defenders still on the quiet side at map point", () => {
    const rs = [14, 16, 19, 22].map((n) => R(n, "B", ["A"])).concat(R(23, "B", ["A"], {
      score: { attack: 12, defend: 10 }, defenders: { A: ["Verno", "artzin", "aspas"], B: ["cortezia"], Mid: ["xenom"] },
    }));
    expect(aside(rs, { ...ctx, defend: "MIBR" })).toEqual({
      heading: "At 1:20, find the quiet side.",
      text: ["The spike went to the other side all five times.", "At map point, MIBR still had three of their five on A."],
    });
  });
  it("names the round when it isn't map point", () => {
    const rs = [R(9, "B", ["A"], { defenders: { A: ["a", "b", "c"], B: ["d"] } })];
    expect(aside(rs, ctx).text[1]).toBe("In round 9, Cloud9 still had three of their four on A.");
  });
  it("Ascent: a hit, a defender kept there, defused", () => {
    const rs = [R(2, "B", ["B"]), R(3, "A", ["B"]), R(5, "A", ["B"]), R(8, "B", ["B"], {
      footage: { site: "A", agree: 7, of: 7 }, defenders: { A: ["Xeppaa", "mitch", "neT", "v1c"], B: ["OXY"] }, plantLeft: 5.17, how: "defused", attackersWon: false,
    })];
    expect(aside(rs, ctx)).toEqual({
      heading: "On Ascent, quiet isn't safe.",
      text: ["All seven similar rounds said A.", "Cloud9 kept OXY on B anyway.", "G2 planted there with 0:06 left, and Cloud9 defused it and won the round."],
    });
  });
  it("a hit on a site rarely planted when quiet; nobody there; six of seven", () => {
    const rs = [R(4, "A", ["A"], { footage: { site: "B", agree: 6, of: 7 }, plantLeft: 41 })];
    expect(aside(rs, { ...ctx, share: () => 0.07 })).toEqual({
      heading: "Quiet isn't always safe.",
      text: ["Six of the seven similar rounds said B.", "Cloud9 had nobody there.", "G2 planted there with 0:41 left, and it went off."],
    });
  });
  it("says the plant time as the running clock shows it, never 0:00 with a minute left", () => {
    const said = (plantLeft: number) => aside([R(4, "A", ["A"], { footage: { site: "B", agree: 6, of: 7 }, plantLeft })], { ...ctx, share: () => 0.07 }).text[2];
    expect(said(59.95)).toContain("with 1:00 left");
    expect(said(59.5)).toContain("with 1:00 left");
    expect(said(119.6)).toContain("with 2:00 left");
    for (const s of [0, 0.04, 5.17, 30, 41, 59.99, 60.01, 87.25]) expect(said(s)).toContain(`with ${formatClock(s)} left`);
  });
  it("map point: 12 and ahead, or ahead in overtime", () => {
    expect(mapPoint(R(1, "A", [], { score: { attack: 12, defend: 10 } }))).toBe(true);
    expect(mapPoint(R(1, "A", [], { score: { attack: 12, defend: 12 } }))).toBe(false);
    expect(mapPoint(R(1, "A", [], { score: { attack: 13, defend: 12 } }))).toBe(true);
  });
});

describe("the comparison", () => {
  const T: QuietTable = {
    split: { A: { "1:20": [5, 74] }, B: { "1:20": [17, 117] } },
    sunset: { A: { "1:20": [5, 60] }, B: { "1:20": [69, 163] } },
    ascent: { A: { "1:20": [41, 136] }, B: { "1:20": [34, 139] } },
    abyss: { A: { "1:20": [6, 44] } }, // under 60 quiet rounds: never chosen
  };
  it("no hit: this site, then the site planted most often anyway", () =>
    expect(comparison(T, "split", "A", false).map((x) => `${x.map} ${x.site} ${x.v.join("/")}`)).toEqual(["split A 5/74", "sunset B 69/163"]));
  it("a hit: the site planted least often, then this one", () =>
    expect(comparison(T, "ascent", "B", true).map((x) => `${x.map} ${x.site} ${x.v.join("/")}`)).toEqual(["split A 5/74", "ascent B 34/139"]));
});
