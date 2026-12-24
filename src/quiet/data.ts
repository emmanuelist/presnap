// The quiet-sites data: one small table for every map and clock time, and one file of
// rounds per map, loaded when that map is picked.

import type { Site, XY } from "../types";
import type { Cell, QuietTable } from "../end/story";

export type QuietIndex = {
  table: QuietTable;
  /** at 1:20, per "map site": quiet rounds by how many attackers were in mid */
  byMid: Record<string, Record<"none" | "one or two" | "three or more", Cell>>;
  caption: string;
  clocks: string[];
};
/** One planted round: its match (series, scheduled start), where the spike went, attackers per side at the stop, and where each stood. */
export type QuietRow = { s: string; w: string; site: Site; c: Partial<Record<string, number>>; plant: XY; P: XY[] };
export type QuietRows = { map: string; clocks: Record<string, QuietRow[]> };

const cache = new Map<string, Promise<unknown>>();
function once<T>(path: string): Promise<T> {
  if (!cache.has(path)) cache.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); }));
  return cache.get(path) as Promise<T>;
}
export const loadQuiet = () => once<QuietIndex>("/derived/quiet.json");
export const loadQuietRows = (map: string) => once<QuietRows>(`/derived/quiet-${map}.json`);

/** Quiet: no living attacker's nearest callout belongs to that site at the stop. */
export const isQuiet = (r: QuietRow, site: string) => !r.c[site];
export const mapTitle = (m: string) => m[0].toUpperCase() + m.slice(1);
