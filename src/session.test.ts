import { describe, expect, it } from "vitest";
import { addRecord, loadRecords, pickStart, saveRecords, type RoundRecord, type SessionInfo } from "./session";

const sessions: SessionInfo[] = [
  { id: "g2-mibr-split-2025-05-03", kind: "match", map: "split", attack: "G2 Esports", public: true, drills: ["s14", "s16", "s17", "s19", "s22", "s23"] },
  { id: "g2-cloud9-ascent-2025-08-17", kind: "match", map: "ascent", attack: "G2 Esports", public: true, drills: ["c2", "c3", "c5", "c8"] },
];

describe("pickStart", () => {
  it("opens the first session's first round by default", () => {
    expect(pickStart(sessions, "")).toMatchObject({ session: { id: sessions[0].id }, index: 0 });
  });
  it("?session= opens that session", () => {
    expect(pickStart(sessions, "?session=g2-cloud9-ascent-2025-08-17").session.id).toBe(sessions[1].id);
  });
  it("?drill= opens one round inside its session", () => {
    expect(pickStart(sessions, "?drill=c5")).toMatchObject({ session: { id: sessions[1].id }, index: 2 });
  });
  it("a reload carries on from the first round not yet played", () => {
    expect(pickStart(sessions, "", () => 3).index).toBe(3);
    expect(pickStart(sessions, "", () => 9).index).toBe(5);
  });
  it("?rehearse opens the next match to play, where it was left", () => {
    const played = (id: string) => (id === sessions[0].id ? 6 : 1);
    expect(pickStart(sessions, "?rehearse", played)).toMatchObject({ session: { id: sessions[1].id }, index: 1 });
    expect(pickStart(sessions, "?rehearse", () => 0).session.id).toBe(sessions[0].id);
    expect(pickStart(sessions, "?rehearse", () => 99).session.id).toBe(sessions[0].id);
  });
});

describe("records", () => {
  const r = (drill: string, right = true): RoundRecord => ({ drill, call: "B", right, ms: 1200, planted: "B" });
  it("keeps the first call on a round", () => {
    const a = addRecord([], r("s14", true));
    expect(addRecord(a, r("s14", false))).toEqual(a);
    expect(addRecord(a, r("s16"))).toHaveLength(2);
  });
  it("survive a reload through sessionStorage", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    saveRecords("x", [r("s14")], store);
    expect(loadRecords("x", store)).toEqual([r("s14")]);
    expect(loadRecords("other", store)).toEqual([]);
  });
});
