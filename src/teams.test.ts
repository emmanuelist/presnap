import { describe, expect, it } from "vitest";
import { possessive, shortTeam } from "./teams";

describe("shortTeam", () => {
  it("drops an esports suffix in any case", () => {
    expect(shortTeam("G2 Esports")).toBe("G2");
    expect(shortTeam("2GAME eSports")).toBe("2GAME");
    expect(shortTeam("WOLVES ESPORTS")).toBe("WOLVES");
    expect(shortTeam("KRÜ Esports")).toBe("KRÜ");
  });
  it("keeps every other name whole", () => {
    expect(shortTeam("100 Thieves")).toBe("100 Thieves");
    expect(shortTeam("Team Heretics")).toBe("Team Heretics");
    expect(shortTeam("Cloud9")).toBe("Cloud9");
  });
  it("possessive", () => {
    expect(possessive("G2")).toBe("G2's");
    expect(possessive("Sentinels")).toBe("Sentinels'");
  });
});

describe("siteList: the start panel's words", () => {
  it("two sites and three", async () => {
    const { siteList } = await import("./table/panels");
    expect(siteList(["B", "A"])).toBe("A or B");
    expect(siteList(["C", "B", "A"])).toBe("A, B or C");
  });
});
