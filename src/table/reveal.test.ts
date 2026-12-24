import { describe, expect, it } from "vitest";
import { landingAt, readOf, revealSpeed, skips } from "./reveal";

const key = (key: string, more: Partial<KeyboardEvent> = {}) =>
  ({ key, repeat: false, metaKey: false, ctrlKey: false, altKey: false, ...more }) as KeyboardEvent;

describe("skips", () => {
  it("a fresh key press skips the landing", () => {
    expect(skips(key("x"))).toBe(true);
    expect(skips(key(" "))).toBe(true);
    expect(skips(key("Escape"))).toBe(true);
  });
  it("holding A or B after the call does not skip it: repeats are ignored", () => {
    expect(skips(key("a", { repeat: true }))).toBe(false);
    expect(skips(key("b", { repeat: true }))).toBe(false);
  });
  it("a modifier on its own does not skip, nor does a shortcut", () => {
    for (const k of ["Shift", "Control", "Alt", "Meta", "CapsLock"]) expect(skips(key(k))).toBe(false);
    expect(skips(key("r", { metaKey: true }))).toBe(false);
  });
});

describe("revealSpeed", () => {
  it("keeps the usual speed when the plant comes soon", () => {
    expect(revealSpeed(20, 40)).toBe(4);
  });
  it("speeds up so the plant comes within about 8 s of the call", () => {
    // Split r23: stop 19.80, plant 90.33 -> 70.5 s of tape
    const s = revealSpeed(19.8, 90.33);
    expect((90.33 - 19.8) / s).toBeLessThanOrEqual(8);
    expect(Number.isInteger(s)).toBe(true);
  });
});

describe("landingAt", () => {
  const n = 7, total = 4200; // 600 ms a round
  it("starts with nothing landed", () => {
    expect(landingAt(0, n, total)).toMatchObject({ landed: 0, current: -1, done: false });
  });
  it("lands one round at a time; its plant follows after 40% of its slot", () => {
    const a = landingAt(100, n, total);
    expect(a).toMatchObject({ landed: 1, current: 0 });
    expect(a.planted(0)).toBe(false);
    const b = landingAt(300, n, total);
    expect(b.planted(0)).toBe(true);
    expect(landingAt(1300, n, total)).toMatchObject({ landed: 3, current: 2 });
  });
  it("ends on every round and plant shown", () => {
    const e = landingAt(total, n, total);
    expect(e).toMatchObject({ landed: 7, current: -1, done: true });
    expect([...Array(n).keys()].every(e.planted)).toBe(true);
  });
});

const looks = (sites: string, series = "s1") =>
  [...sites].map((site, i) => ({ site, series: i < 4 ? series : `x${i}` })) as { site: "A" | "B"; series: string }[];

describe("readOf: judge the read, not only the result", () => {
  it("a right call that matches the footage", () => {
    const r = readOf("B", "B", looks("BBBBBBB"));
    expect(r.right).toBe(true);
    expect(r.headline).toBe("Good read. They planted B.");
  });
  it("a wrong call against strong footage", () => {
    const r = readOf("A", "B", looks("BBBBBBB"));
    expect(r.right).toBe(false);
    expect(r.headline).toBe("They planted B.");
    expect(r.judgement).toBe("The footage said B: 7 of the 7 similar rounds went B.");
  });
  it("round 17: the wrong site after 6 of 7 went the other way is still a fair read", () => {
    const r = readOf("B", "A", looks("BBBBBBA"));
    expect(r.judgement).toBe("B was a fair read: 6 of the 7 similar rounds went B.");
  });
  it("round 17 called right: you beat the footage", () => {
    const r = readOf("A", "A", looks("BBBBBBA"));
    expect(r.headline).toBe("Good read. They planted A.");
    expect(r.judgement).toBe("You beat the footage.");
  });
  it("three sites, all different: the footage missed it too, and its own site is named", () => {
    const looks3 = [..."CCCACCC"].map((site, i) => ({ site, series: `s${i}` })) as { site: "A" | "B" | "C"; series: string }[];
    expect(readOf("A", "B", looks3).judgement).toBe("The footage missed it too: 6 of the 7 similar rounds went C.");
  });
  it("counts the matches the similar rounds come from", () => {
    expect(readOf("B", "B", looks("BBBBBBB")).matches).toBe(4);
  });
});
