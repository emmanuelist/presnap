// The library: every drill as one tick, by attacking team (rows) and map (columns), in date order.
// Tested in data.test.ts.

import type { IndexEntry, SessionInfo } from "../session";

export type Tab = "call" | "stay";

/** How a team is named in the library's rows. */
const SHORT: Record<string, string> = {
  "G2 Esports": "G2", "KRÜ Esports": "KRÜ", "Leviatán Esports": "Leviatán", "2GAME eSports": "2GAME", "WOLVES ESPORTS": "Wolves",
  "Bilibili Gaming": "Bilibili", "Rex Regum Qeon": "RRQ", "Team Heretics": "Heretics", "Team Liquid": "Liquid", "Xi Lai Gaming": "Xi Lai",
};
export const rowName = (team: string) => SHORT[team] ?? team;

export interface Row { team: string; name: string; n: number; cells: Record<string, IndexEntry[]> }
export interface Library { tab: Tab; total: number; focus: number; maps: string[]; rows: Row[] }

const series = (e: IndexEntry) => e.id.split("-").at(-2) ?? "";

/** Rows by attacking team, most rounds first; ticks in date order. `focus` is the defending team shown in blue. */
export function buildLibrary(entries: IndexEntry[], tab: Tab, focus: string, onlyFocus = false): Library {
  const mine = entries.filter((e) => e.kind === tab);
  const maps = [...new Set(mine.map((e) => e.map))].sort();
  const shown = onlyFocus ? mine.filter((e) => e.defend === focus) : mine;
  const by = new Map<string, Row>();
  for (const e of [...shown].sort((a, b) => a.date.localeCompare(b.date) || series(a).localeCompare(series(b)) || a.round - b.round)) {
    const row = by.get(e.attack) ?? { team: e.attack, name: rowName(e.attack), n: 0, cells: {} };
    (row.cells[e.map] ??= []).push(e);
    row.n += 1;
    by.set(e.attack, row);
  }
  const rows = [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  return { tab, total: mine.length, focus: mine.filter((e) => e.defend === focus).length, maps, rows };
}

/** "G2 on Ascent, 24 rounds, 8 matches" */
export function cellWords(row: Row, map: string, title: (m: string) => string) {
  const v = row.cells[map] ?? [];
  const matches = new Set(v.map(series)).size;
  return { what: `${row.name} on ${title(map)}`, count: `${v.length} ${v.length === 1 ? "round" : "rounds"}, ${matches} ${matches === 1 ? "match" : "matches"}` };
}

/** Rehearse opens the session of the cell's first round not played yet (else its first round's). */
export function rehearseTarget(cell: IndexEntry[], played: (id: string) => boolean, sessions: SessionInfo[]): string | null {
  const first = cell.find((e) => !played(e.id)) ?? cell[0];
  if (!first) return null;
  return sessions.find((s) => s.id === first.session)?.id ?? null;
}

/** The address of a cell: ?library=stay&cell=g2-esports.ascent */
export const cellKey = (team: string, map: string) => `${team.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.${map}`;
export function findCell(lib: Library, key: string | null): { r: number; c: number } | null {
  if (!key) return null;
  for (let r = 0; r < lib.rows.length; r++)
    for (let c = 0; c < lib.maps.length; c++)
      if (lib.rows[r].cells[lib.maps[c]] && cellKey(lib.rows[r].team, lib.maps[c]) === key) return { r, c };
  return null;
}

/** Where the library opens: the cell with the most rounds the focus team defended (then the most rounds). */
export function firstCell(lib: Library, focus: string): { r: number; c: number } | null {
  let best: { r: number; c: number } | null = null, key = [-1, -1];
  lib.rows.forEach((row, r) => lib.maps.forEach((m, c) => {
    const v = row.cells[m];
    if (!v) return;
    const k = [v.filter((e) => e.defend === focus).length, v.length];
    if (k[0] > key[0] || (k[0] === key[0] && k[1] > key[1])) { best = { r, c }; key = k; }
  }));
  return best;
}

/** Arrow keys: the next cell with rounds in that direction (rows and columns skip empty cells). */
export function step(lib: Library, at: { r: number; c: number }, key: string): { r: number; c: number } {
  const has = (r: number, c: number) => !!lib.rows[r]?.cells[lib.maps[c]];
  const [dr, dc] = key === "ArrowUp" ? [-1, 0] : key === "ArrowDown" ? [1, 0] : key === "ArrowLeft" ? [0, -1] : key === "ArrowRight" ? [0, 1] : [0, 0];
  if (dc) {
    for (let c = at.c + dc; c >= 0 && c < lib.maps.length; c += dc) if (has(at.r, c)) return { r: at.r, c };
    return at;
  }
  for (let r = at.r + dr; r >= 0 && r < lib.rows.length; r += dr) {
    if (has(r, at.c)) return { r, c: at.c };
    // no rounds in this column on that row: the nearest column that has some
    for (let d = 1; d < lib.maps.length; d++)
      for (const c of [at.c - d, at.c + d]) if (c >= 0 && c < lib.maps.length && has(r, c)) return { r, c };
  }
  return at;
}
