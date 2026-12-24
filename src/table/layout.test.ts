import { describe, expect, it } from "vitest";
import { inMapOrder, declutter, overlaps, placeSiteLetter, placeTags, type Rect2 } from "./layout";

describe("declutter", () => {
  it("separates players standing on the same spot, by a bounded amount", () => {
    const pts: [number, number][] = [[100, 100], [100, 100], [101, 100], [300, 300]];
    const out = declutter(pts, 20, 16);
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++)
        expect(Math.hypot(out[i][0] - out[j][0], out[i][1] - out[j][1])).toBeGreaterThanOrEqual(19.5);
    out.forEach((p, i) => expect(Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])).toBeLessThanOrEqual(16.01));
    expect(out[3]).toEqual([300, 300]); // a lone player never moves
  });
  it("fans six players on one spot onto the smallest ring that fits them", () => {
    const pts = Array.from({ length: 6 }, (_, i): [number, number] => [200 + i * 0.5, 200]);
    const out = declutter(pts, 29, 17);
    for (let i = 0; i < 6; i++)
      for (let j = i + 1; j < 6; j++)
        expect(Math.hypot(out[i][0] - out[j][0], out[i][1] - out[j][1])).toBeGreaterThanOrEqual(28.5);
    const ring = 29 / (2 * Math.sin(Math.PI / 6)); // 29 px
    out.forEach(([x, y]) => expect(Math.hypot(x - 201.25, y - 200)).toBeLessThanOrEqual(ring + 1));
  });
});

describe("placeTags", () => {
  const bounds = { w: 800, h: 600 };
  it("gives five stacked players five tags that overlap nothing", () => {
    const anchors = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, x: 400 + i, y: 300, w: 80, h: 34 }));
    const pucks: Rect2[] = anchors.map((a) => ({ x0: a.x - 10, y0: a.y - 10, x1: a.x + 10, y1: a.y + 10 }));
    const tags = placeTags(anchors, pucks, bounds);
    expect(tags).toHaveLength(5);
    const boxes = tags.map((t) => ({ x0: t.x, y0: t.y, x1: t.x + t.w, y1: t.y + t.h }));
    boxes.forEach((b, i) => {
      expect(b.x0).toBeGreaterThanOrEqual(0);
      expect(b.y0).toBeGreaterThanOrEqual(0);
      expect(b.x1).toBeLessThanOrEqual(bounds.w);
      expect(b.y1).toBeLessThanOrEqual(bounds.h);
      pucks.forEach((p) => expect(overlaps(b, p)).toBe(false));
      boxes.slice(i + 1).forEach((o) => expect(overlaps(b, o)).toBe(false));
    });
  });
  it("keeps tags off blocked panels", () => {
    const panel = { x0: 420, y0: 200, x1: 800, y1: 400 };
    const [t] = placeTags([{ id: "a", x: 410, y: 300, w: 80, h: 34 }], [panel], bounds);
    expect(overlaps({ x0: t.x, y0: t.y, x1: t.x + t.w, y1: t.y + t.h }, panel)).toBe(false);
  });
});

describe("placeSiteLetter", () => {
  // 20x20 floor, all walkable except a hole in the middle where the site point is
  const n = 20;
  const keep = new Uint8Array(n * n).fill(1);
  for (let j = 8; j < 12; j++) for (let i = 8; i < 12; i++) keep[j * n + i] = 0;
  const mask = { n, keep };
  it("moves the letter off a hole onto clear floor, near the site", () => {
    const at = placeSiteLetter(mask, [0.5, 0.5], 0.06, 0.06, [], 0);
    const onFloor = (x: number, y: number) => keep[Math.floor(y * n) * n + Math.floor(x * n)] === 1;
    for (const dx of [-0.06, 0, 0.06]) for (const dy of [-0.06, 0, 0.06]) expect(onFloor(at[0] + dx, at[1] + dy)).toBe(true);
    expect(Math.hypot(at[0] - 0.5, at[1] - 0.5)).toBeLessThan(0.25);
  });
  it("keeps clear of players", () => {
    const player: [number, number] = [0.5, 0.25];
    const at = placeSiteLetter({ n, keep: new Uint8Array(n * n).fill(1) }, [0.5, 0.25], 0.05, 0.05, [player], 0.04);
    expect(Math.max(Math.abs(at[0] - player[0]), Math.abs(at[1] - player[1]))).toBeGreaterThan(0.05 + 0.04 - 1e-9);
  });
});

describe("inMapOrder: the keys follow the map", () => {
  it("two sites: B on the left of the map gives the B key on the left", () => {
    expect(inMapOrder([{ site: "A", x: 900 }, { site: "B", x: 200 }])).toEqual(["B", "A"]);
  });
  it("three sites, as on Haven and Lotus, read left to right", () => {
    expect(inMapOrder([{ site: "B", x: 520 }, { site: "A", x: 980 }, { site: "C", x: 140 }])).toEqual(["C", "B", "A"]);
    expect(inMapOrder([{ site: "A", x: 100 }, { site: "B", x: 500 }, { site: "C", x: 900 }])).toEqual(["A", "B", "C"]);
  });
});
