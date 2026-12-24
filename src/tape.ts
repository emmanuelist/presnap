import type { Counts, Drill, Site, XY } from "./types";

type Track = [number, number, number][];

/** Linear interpolation between GRID's sparse samples. */
export function positionAt(track: Track, t: number): XY | null {
  if (!track.length) return null;
  if (t <= track[0][0]) return [track[0][1], track[0][2]];
  const last = track[track.length - 1];
  if (t >= last[0]) return [last[1], last[2]];
  let lo = 0;
  let hi = track.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (track[mid][0] <= t) lo = mid;
    else hi = mid;
  }
  const [t0, x0, y0] = track[lo];
  const [t1, x1, y1] = track[hi];
  const f = (t - t0) / (t1 - t0);
  return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
}

/** The path walked so far, ending exactly where the dot is. */
export function trailUntil(track: Track, t: number): XY[] {
  const pts: XY[] = [];
  for (const [ts, x, y] of track) {
    if (ts > t) break;
    pts.push([x, y]);
  }
  const now = positionAt(track, t);
  if (now) {
    const tail = pts[pts.length - 1];
    if (!tail || tail[0] !== now[0] || tail[1] !== now[1]) pts.push(now);
  }
  return pts;
}

export function deathTime(kills: Drill["kills"], pid: string): number | null {
  const k = kills.find((k) => k.victim === pid);
  return k ? k.t : null;
}

export const SPIKE_SECONDS = 45;

export function clockAt(t: number, roundClock: number, plant: { t: number } | null) {
  if (plant && t >= plant.t) {
    return { kind: "spike" as const, seconds: round1(Math.max(0, SPIKE_SECONDS - (t - plant.t))) };
  }
  return { kind: "round" as const, seconds: round1(Math.max(0, roundClock - t)) };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** 75 -> "1:15", the way the in-game clock reads. Rounds to a tenth first, as the
 *  running clock does, so the stop reads the same in the panel and in the text. */
export function formatClock(seconds: number): string {
  const s = Math.ceil(round1(seconds) - 1e-6);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function total(c: Counts): number {
  return Object.values(c).reduce((a, b) => a + (b ?? 0), 0);
}

export function sitesOf(c: Counts): Site[] {
  return (Object.keys(c) as Site[]).sort();
}

export function favourite(c: Counts): Site {
  return sitesOf(c).reduce((best, s) => ((c[s] ?? 0) > (c[best] ?? 0) ? s : best));
}

export function pct(n: number, of: number): string {
  return of ? `${Math.round((100 * n) / of)}%` : "–";
}
