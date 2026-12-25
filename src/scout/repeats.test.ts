import { describe, expect, it } from "vitest";
import { forecastWords, secondTest, type Repeats } from "./Repeats";

// The two repeats.json files, as far as the table reads them (pipeline/gc_expected.json holds the second)
const band = (next: [number, number], fav: [number, number]) => ({ group: "players" as const, nextMatch: next, everyoneElsesFavourite: fav });
const vct = {
  agent: band([1963, 2291], [0, 0]), operator: { group: "players", nextMatch: [910, 1174] }, site: band([1171, 2448], [1154, 2437]),
  spot0: band([730, 4471], [0, 1]), spot1: band([720, 2396], [0, 1]), spot2: band([741, 1828], [0, 1]), spot3: band([524, 980], [0, 1]),
  spot4: band([549, 819], [0, 1]), spot5: band([1543, 1880], [0, 1]), matches: 129,
} as unknown as Repeats;
const gc = {
  agent: band([2284, 3136], [418, 3136]), operator: { group: "players", nextMatch: [1023, 1655] }, site: band([1518, 3067], [1455, 3055]),
  spot0: band([667, 4186], [290, 2907]), spot1: band([820, 2354], [315, 2121]), spot2: band([982, 2351], [496, 2198]), spot3: band([835, 1572], [429, 1519]),
  spot4: band([870, 1413], [513, 1347]), spot5: band([1125, 1515], [764, 1460]), matches: 183,
} as unknown as Repeats;

describe("the second test", () => {
  it("the four rows, with every band from 4 in 10 up added together", () => {
    const rows = secondTest(vct, gc);
    expect(rows.map((r) => [r.label, r.first, r.second, r.guess])).toEqual([
      ["Same agent on this map", [1963, 2291], [2284, 3136], [418, 3136]],
      ["Same ability, same spot", [4077, 7903], [4632, 9205], [2517, 8645]],
      ["Who has the Operator", [910, 1174], [1023, 1655], null],
      ["The site they plant", [1171, 2448], [1518, 3067], [1455, 3055]],
    ]);
  });
  it("the forecast's line says how far off it ran, with its counts", () => {
    expect(forecastWords({ findings: 1118, rounds: 7723, said: 3787, cameBack: 3925, plain: 4789, miss: 21.8 }, 429))
      .toBe("The forecast ran 138 rounds low over 429 nights: it said 3,787 of 7,723, and 3,925 came back.");
    expect(forecastWords({ findings: 1, rounds: 10, said: 5, cameBack: 4, plain: 5, miss: 1 }, 1)).toBe("The forecast ran 1 round high over 1 night: it said 5 of 10, and 4 came back.");
  });
});
