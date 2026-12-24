import { describe, expect, it } from "vitest";
import type { IndexEntry } from "../session";
import { buildLibrary, cellKey, cellWords, findCell, firstCell, rehearseTarget, rowName, step } from "./data";

const e = (id: string, attack: string, defend: string, map: string, date: string, round: number, session = "s1", kind: "call" | "stay" = "call"): IndexEntry =>
  ({ id, kind, attack, defend, map, date, round, session, score: { attack: 0, defend: 0 } });

const ENTRIES = [
  e("ascent-200-r5", "G2 Esports", "Cloud9", "ascent", "2025-08-17", 5, "a"),
  e("ascent-200-r2", "G2 Esports", "Cloud9", "ascent", "2025-08-17", 2, "a"),
  e("ascent-100-r9", "G2 Esports", "MIBR", "ascent", "2025-05-03", 9, "b"),
  e("split-100-r3", "G2 Esports", "MIBR", "split", "2025-05-03", 3, "c"),
  e("bind-300-r1", "Sentinels", "LOUD", "bind", "2025-06-01", 1, "d"),
  e("stay-ascent-200-r2", "G2 Esports", "Cloud9", "ascent", "2025-08-17", 2, "x", "stay"),
];

describe("the library", () => {
  it("rows by attacking team, most first; ticks in date order; one tab at a time", () => {
    const lib = buildLibrary(ENTRIES, "call", "Cloud9");
    expect(lib.total).toBe(5);
    expect(lib.focus).toBe(2);
    expect(lib.maps).toEqual(["ascent", "bind", "split"]);
    expect(lib.rows.map((r) => [r.name, r.n])).toEqual([["G2", 4], ["Sentinels", 1]]);
    expect(lib.rows[0].cells.ascent.map((x) => x.id)).toEqual(["ascent-100-r9", "ascent-200-r2", "ascent-200-r5"]);
    expect(buildLibrary(ENTRIES, "stay", "Cloud9").total).toBe(1);
  });
  it("show only Cloud9 drops empty rows but keeps the totals", () => {
    const lib = buildLibrary(ENTRIES, "call", "Cloud9", true);
    expect(lib.rows.map((r) => r.name)).toEqual(["G2"]);
    expect(lib.rows[0].cells.split).toBeUndefined();
    expect(lib.total).toBe(5);
  });
  it("short names", () => {
    expect(rowName("WOLVES ESPORTS")).toBe("Wolves");
    expect(rowName("Rex Regum Qeon")).toBe("RRQ");
    expect(rowName("Cloud9")).toBe("Cloud9");
  });
  it("a cell in words", () => {
    const lib = buildLibrary(ENTRIES, "call", "Cloud9");
    expect(cellWords(lib.rows[0], "ascent", (m) => m[0].toUpperCase() + m.slice(1))).toEqual({ what: "G2 on Ascent", count: "3 rounds, 2 matches" });
  });
  it("rehearse opens the session of the first round not played yet", () => {
    const lib = buildLibrary(ENTRIES, "call", "Cloud9");
    const cell = lib.rows[0].cells.ascent;
    const sessions = ["a", "b"].map((id) => ({ id, kind: "match" as const, map: "ascent", attack: "G2 Esports", public: false, drills: [] }));
    expect(rehearseTarget(cell, () => false, sessions)).toBe("b");
    expect(rehearseTarget(cell, (id) => id === "ascent-100-r9", sessions)).toBe("a");
    expect(rehearseTarget(cell, () => true, sessions)).toBe("b");
  });
  it("opens on the cell with the most rounds Cloud9 defended", () => {
    const lib = buildLibrary(ENTRIES, "call", "Cloud9");
    expect(firstCell(lib, "Cloud9")).toEqual({ r: 0, c: 0 }); // G2 on Ascent: 2 of them
    expect(firstCell(buildLibrary(ENTRIES, "call", "LOUD"), "LOUD")).toEqual({ r: 1, c: 1 }); // Sentinels on Bind
  });
  it("addresses and arrow keys", () => {
    const lib = buildLibrary(ENTRIES, "call", "Cloud9");
    expect(cellKey("KRÜ Esports", "split")).toBe("kru-esports.split");
    expect(findCell(lib, "g2-esports.split")).toEqual({ r: 0, c: 2 });
    expect(findCell(lib, "g2-esports.bind")).toBeNull();
    expect(step(lib, { r: 0, c: 0 }, "ArrowRight")).toEqual({ r: 0, c: 2 }); // skips G2's empty Bind
    expect(step(lib, { r: 0, c: 0 }, "ArrowDown")).toEqual({ r: 1, c: 1 }); // Sentinels have only Bind
    expect(step(lib, { r: 1, c: 1 }, "ArrowDown")).toEqual({ r: 1, c: 1 });
  });
});
