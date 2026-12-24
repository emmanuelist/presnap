import type { MapData, XY } from "../types";
import { project, type Cam } from "./camera";
import { overlaps, type Rect2 } from "./layout";
import { floorMask } from "./slab";
import { zonesOf } from "./zones";

/**
 * A spot for a whole side's label ("3 defenders, 0 attackers", "1 in mid"): inside the zone, on floor, clear of
 * everything else, as near the middle of the zone as it can be.
 */
export function zoneLabelSpot(map: MapData, cam: Cam, side: string, w: number, h: number, avoid: Rect2[], screen: { w: number; h: number }): XY | null {
  const { n, grid } = zonesOf(map);
  const { n: fn, keep } = floorMask(map);
  const floor = (x: number, y: number) => { const i = Math.floor(x * fn), j = Math.floor(y * fn); return i >= 0 && j >= 0 && i < fn && j < fn && keep[j * fn + i] === 1; };
  const zone = (x: number, y: number) => { const i = Math.floor(x * n), j = Math.floor(y * n); return i >= 0 && j >= 0 && i < n && j < n && grid[j * n + i] === side; };
  const cells: XY[] = [];
  const step = 4;
  for (let j = 0; j < n; j += step) for (let i = 0; i < n; i += step) { const x = (i + 0.5) / n, y = (j + 0.5) / n; if (zone(x, y) && floor(x, y)) cells.push([x, y]); }
  if (!cells.length) return null;
  const mid: XY = [cells.reduce((a, c) => a + c[0], 0) / cells.length, cells.reduce((a, c) => a + c[1], 0) / cells.length];
  const c = Math.cos((cam.tilt * Math.PI) / 180);
  const hw = w / 2 / cam.K, hh = h / 2 / (cam.K * c);
  // the centre must be on the zone's floor; the rest of the label may run past it (it carries
  // its own dark outline), but the more of it that sits on the zone, the better
  let best: XY | null = null, bs = Infinity;
  for (const [x, y] of cells) {
    const d = Math.hypot(x - mid[0], y - mid[1]);
    if (d >= bs) continue;
    let off = 0;
    for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) if (!floor(x + (a / 2) * hw, y + b * hh) || !zone(x + (a / 2) * hw, y + b * hh)) off++;
    const score = d + off * 0.012;
    if (score >= bs) continue;
    const [sx, sy] = project(cam, x, y);
    const r: Rect2 = { x0: sx - w / 2, y0: sy - h / 2, x1: sx + w / 2, y1: sy + h / 2 };
    if (r.x0 < 0 || r.x1 > screen.w || r.y0 < 0 || r.y1 > screen.h || avoid.some((q) => overlaps(q, r))) continue;
    best = [sx, sy]; bs = score;
  }
  return best;
}
