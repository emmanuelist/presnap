import type { MapData } from "../types";

// The map as a physical slab under one light (DESIGN-BRIEF "Look → Map").
// - Floor: every cell a player stood on; the more traffic, the lighter.
// - Outline smoothed (close, drop islands, blur + threshold) before any edge is drawn.
// - Light from the top left: a pale rim on top-left edges; a dark side and a soft
//   shadow to the bottom right. No walls: empty space is not proof of a wall.
// Contrast: quietest floor #4e5157, x0.88 at the freeze = ~#45474c, on #0a0b0d is 2.0:1; lanes go far brighter.

const BASE = [78, 81, 87]; // quietest floor
const LANE = [232, 233, 235]; // most-walked lanes
const SIDE = [33, 35, 39]; // slab thickness
const THICK_AT_1600 = 14; // px of visible thickness at 1600 px per side

export interface FloorMask { n: number; raw: Uint8Array; keep: Uint8Array }

/** Where the floor is: cells players stood on, closed, despurred, islands dropped.
 *  Pure (no DOM), so site-letter placement and tests can use it too. */
const masks = new WeakMap<object, FloorMask>();

/** Cached per map: several parts of the table ask for it on every round. */
export function floorMask(map: Pick<MapData, "grid" | "fine">): FloorMask {
  let m = masks.get(map);
  if (!m) masks.set(map, (m = buildMask(map)));
  return m;
}

function buildMask(map: Pick<MapData, "grid" | "fine">): FloorMask {
  const g = map.fine ?? map.grid;
  const n = g.n;
  const raw = Uint8Array.from(atob(g.data), (c) => c.charCodeAt(0));
  const r2 = Math.round((2 * n) / 192); // closing radius: the same distance at any resolution

  // 1. presence -> close (dilate 2, erode 2) -> drop islands under 24 cells
  const on = Uint8Array.from(raw, (v) => (v > 0 ? 1 : 0));
  const morph = (src: Uint8Array, r: number, dilate: boolean) => {
    const dst = new Uint8Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let hit = !dilate;
        for (let dj = -r; dj <= r && hit === !dilate; dj++)
          for (let di = -r; di <= r; di++) {
            if (di * di + dj * dj > r * r) continue;
            const a = i + di, b = j + dj;
            const v = a >= 0 && b >= 0 && a < n && b < n ? src[b * n + a] : 0;
            if (dilate && v) { hit = true; break; }
            if (!dilate && !v) { hit = false; break; }
          }
        dst[j * n + i] = hit ? 1 : 0;
      }
    return dst;
  };
  const r1 = Math.max(1, Math.round(n / 192));
  const closed = morph(morph(morph(morph(on, r2, true), r2, false), r1, false), r1, true);
  const label = new Int32Array(n * n).fill(-1);
  const keep = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) {
    if (!closed[k] || label[k] >= 0) continue;
    const stack = [k];
    const comp: number[] = [];
    label[k] = k;
    while (stack.length) {
      const c = stack.pop()!;
      comp.push(c);
      const i = c % n, j = (c / n) | 0;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const q = b * n + a;
        if (closed[q] && label[q] < 0) { label[q] = k; stack.push(q); }
      }
    }
    if (comp.length >= 24 * (n / 192) ** 2) for (const c of comp) keep[c] = 1;
  }

  return { n, raw, keep };
}

// A session plays many rounds on one map: render its slab once (about a second of work at 2400 px).
const slabs = new WeakMap<MapData, Map<number, string>>();

/** px: rendered pixels per map side. Ask for more when the camera moves in, so the floor stays sharp. */
export function renderSlab(map: MapData, px = 1600): string {
  let byPx = slabs.get(map);
  if (!byPx) slabs.set(map, (byPx = new Map()));
  let url = byPx.get(px);
  if (!url) byPx.set(px, (url = drawSlab(map, px)));
  return url;
}

function drawSlab(map: MapData, px: number): string {
  const SLAB_PX = px;
  const u = px / 1600; // every pixel distance below is tuned at 1600
  const THICK = Math.round(THICK_AT_1600 * u);
  const { n, raw, keep } = floorMask(map);

  const small = (alpha: (k: number) => number) => {
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(n, n);
    for (let k = 0; k < n * n; k++) {
      img.data[k * 4] = img.data[k * 4 + 1] = img.data[k * 4 + 2] = 255;
      img.data[k * 4 + 3] = alpha(k);
    }
    ctx.putImageData(img, 0, 0);
    return c;
  };
  const up = (src: HTMLCanvasElement, blur: number) => {
    const c = document.createElement("canvas");
    c.width = c.height = SLAB_PX;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(src, 0, 0, SLAB_PX, SLAB_PX);
    return ctx.getImageData(0, 0, SLAB_PX, SLAB_PX).data;
  };

  // 2. smooth outline: heavy blur then threshold gives rounded, even edges
  const shape = up(small((k) => (keep[k] ? 255 : 0)), 9 * u);
  const wear = up(small((k) => (keep[k] ? raw[k] : 0)), 1.4 * u);
  const inside = new Uint8Array(SLAB_PX * SLAB_PX);
  for (let p = 0; p < inside.length; p++) inside[p] = shape[p * 4 + 3] > 128 ? 1 : 0;
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < SLAB_PX && y < SLAB_PX ? inside[y * SLAB_PX + x] : 0);

  // 3. compose: drop shadow, then thickness, then the lit top face
  const out = document.createElement("canvas");
  out.width = out.height = SLAB_PX;
  const ctx = out.getContext("2d")!;
  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = maskCanvas.height = SLAB_PX;
  const mctx = maskCanvas.getContext("2d")!;
  const mimg = mctx.createImageData(SLAB_PX, SLAB_PX);
  for (let p = 0; p < inside.length; p++) if (inside[p]) mimg.data[p * 4 + 3] = 255;
  mctx.putImageData(mimg, 0, 0);

  const tinted = (rgb: number[], alpha: number) => {
    const c = document.createElement("canvas");
    c.width = c.height = SLAB_PX;
    const x = c.getContext("2d")!;
    x.drawImage(maskCanvas, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = `rgba(${rgb.join(",")},${alpha})`;
    x.fillRect(0, 0, SLAB_PX, SLAB_PX);
    return c;
  };
  ctx.save();
  ctx.filter = `blur(${22 * u}px)`;
  ctx.drawImage(tinted([0, 0, 0], 0.85), THICK + 16 * u, THICK + 22 * u);
  ctx.restore();
  const side = tinted(SIDE, 1);
  for (let s = THICK; s > 0; s--) ctx.drawImage(side, s * 0.7, s);

  const top = ctx.getImageData(0, 0, SLAB_PX, SLAB_PX);
  for (let y = 0; y < SLAB_PX; y++)
    for (let x = 0; x < SLAB_PX; x++) {
      const p = y * SLAB_PX + x;
      if (!inside[p]) continue;
      const w = wear[p * 4 + 3] / 255;
      const f = Math.pow(w, 1.7); // only well-walked lanes get bright
      let r = BASE[0] + (LANE[0] - BASE[0]) * f;
      let g = BASE[1] + (LANE[1] - BASE[1]) * f;
      let b = BASE[2] + (LANE[2] - BASE[2]) * f;
      // light from the top left: rim where the top-left neighbour is outside
      const e = Math.max(2, Math.round(3 * u));
      if (!at(x - e, y - e) || !at(x - e - 1, y)) { r += 46; g += 46; b += 46; }
      else if (!at(x + e, y + e)) { r -= 18; g -= 18; b -= 18; }
      // fine grain, like a surface rather than a fill (deterministic hash)
      const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      const grain = ((h % 1000) / 1000 - 0.5) * 10;
      r += grain; g += grain; b += grain;
      const q = p * 4;
      top.data[q] = Math.min(255, r);
      top.data[q + 1] = Math.min(255, g);
      top.data[q + 2] = Math.min(255, b);
      top.data[q + 3] = 255;
    }
  ctx.putImageData(top, 0, 0);
  return out.toDataURL("image/png");
}
