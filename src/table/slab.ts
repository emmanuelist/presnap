import type { MapData } from "../types";
import { tiltShown, type Lift } from "./camera";

// The map as a solid model, drawn once in the pipeline (pipeline/floor.mjs) and loaded as pictures:
// a flat one, seen straight down, and one drawn for the 24 degree camera. Everything in them comes from
// match data: the outline from where players stood, the ground from the heights they stood at, the worn
// trails from their paths. Here: the outline (for placing letters and labels), the pictures' addresses,
// and the lift that keeps players standing on the drawn ground.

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

export type View = "flat" | "tilt";
/** The model's picture: flat while the tape plays and on the phone's flat table, tilted otherwise. */
export const floorPicture = (map: Pick<MapData, "map">, view: View) => `/derived/floor-${map.map}-${view}.jpg`;
/** The block's own shape in that picture, so dimming stays on the map and off the table. */
export const floorMaskUrl = (map: Pick<MapData, "map">, view: View) => `/derived/floor-${map.map}-${view}.png`;
/** Which picture's shape to cut to, for a camera at this tilt. */
export const viewFor = (tilt: number): View => (tiltShown(tilt) >= 0.5 ? "tilt" : "flat");

/**
 * Where the pictures sit: they cover the map's square and a margin round it (map widths), so a block's side and
 * shadow never run out of the picture. `place` is the element's box; `inner` is where the map's square falls in a
 * canvas of `px` pixels laid over that box.
 */
export function pictureBox(map: Pick<MapData, "ground">, cam: { ox: number; oy: number; K: number }) {
  const m = map.ground?.margin ?? 0;
  return {
    place: { left: cam.ox - m * cam.K, top: cam.oy - m * cam.K, width: cam.K * (1 + 2 * m), height: cam.K * (1 + 2 * m) },
    inner: (px: number) => { const u = px / (1 + 2 * m); return { o: m * u, u }; },
  };
}

const lifts = new WeakMap<object, Lift | null>();
/** The lift table from the map file, decoded once; none for older map files. */
export function liftOf(map: Pick<MapData, "ground">): Lift | undefined {
  if (!map.ground) return undefined;
  let l = lifts.get(map);
  if (l === undefined) {
    const { n, scale, lift } = map.ground;
    const bytes = Uint8Array.from(atob(lift), (c) => c.charCodeAt(0));
    const raw = new Int16Array(bytes.buffer, 0, n * n);
    l = { n, v: Float32Array.from(raw, (x) => x * scale) };
    lifts.set(map, l);
  }
  return l ?? undefined;
}
