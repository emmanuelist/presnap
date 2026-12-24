import { describe, expect, it } from "vitest";
import { zoneGrid } from "./zones";

describe("zoneGrid: each cell takes the side of its nearest callout", () => {
  it("splits a map between two callouts down the middle", () => {
    const g = zoneGrid([{ super: "B", at: [0.2, 0.5] }, { super: "A", at: [0.8, 0.5] }], 4);
    expect(g.slice(0, 4)).toEqual(["B", "B", "A", "A"]);
  });
  it("a third callout takes its own neighbourhood", () => {
    const g = zoneGrid([{ super: "B", at: [0.1, 0.1] }, { super: "A", at: [0.9, 0.1] }, { super: "Mid", at: [0.5, 0.9] }], 10);
    expect(g[9 * 10 + 5]).toBe("Mid");
    expect(g[0]).toBe("B");
    expect(g[9]).toBe("A");
  });
});
