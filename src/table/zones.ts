// The quiet side, lit. Each floor cell belongs to the side of its nearest callout:
// the same rule the pipeline uses to place players ("nobody's nearest callout is there").

import type { MapData, XY } from "../types";

type Callout = { super: string; at: XY };

/** For an N×N grid over the map, the side (super-region) of each cell's nearest callout. */
export function zoneGrid(callouts: Callout[], n: number): string[] {
  const out: string[] = new Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n, y = (j + 0.5) / n;
      let best = Infinity, side = "";
      for (const c of callouts) {
        const d = (c.at[0] - x) ** 2 + (c.at[1] - y) ** 2;
        if (d < best) { best = d; side = c.super; }
      }
      out[j * n + i] = side;
    }
  return out;
}

const ZONE_N = 220;
const grids = new WeakMap<MapData, string[]>();

/** The side of every cell of a ZONE_N grid over the map (cached per map). */
export function zonesOf(map: MapData): { n: number; grid: string[] } {
  let grid = grids.get(map);
  if (!grid) grids.set(map, (grid = zoneGrid([...map.sites, ...map.callouts], ZONE_N)));
  return { n: ZONE_N, grid };
}
const canvases = new Map<string, HTMLCanvasElement>();

/**
 * A small canvas whose alpha is the darkness: 0 on the lit sides, `dark` elsewhere,
 * and `dark` × 0.55 on `half` (mid on the Quiet sites page). Scale it onto the floor
 * and clip it to the slab.
 */
export function zoneCanvas(map: MapData, lit: string[], dark: number, half?: string): HTMLCanvasElement {
  const key = `${map.map}|${lit.join(",")}|${dark}|${half ?? ""}`;
  const hit = canvases.get(key);
  if (hit) return hit;
  const { grid } = zonesOf(map);
  const c = document.createElement("canvas");
  c.width = c.height = ZONE_N;
  const g = c.getContext("2d")!;
  const img = g.createImageData(ZONE_N, ZONE_N);
  for (let k = 0; k < grid.length; k++) {
    const side = grid[k];
    const a = lit.includes(side) ? 0 : side === half ? dark * 0.55 : dark;
    img.data[k * 4] = 6; img.data[k * 4 + 1] = 7; img.data[k * 4 + 2] = 9; img.data[k * 4 + 3] = Math.round(255 * a);
  }
  g.putImageData(img, 0, 0);
  canvases.set(key, c);
  return c;
}
