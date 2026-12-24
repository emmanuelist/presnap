// The end of a match, in words. Every rule here is from the brief (JOB-2B, B4) and tested.
// Never say quiet was safe, or that leaving defenders there cost the round: that doesn't hold.

import type { Site } from "../types";

export type EndRound = {
  n: number;
  /** where the spike went */
  site: Site;
  /** sites with no attacker at the stop */
  quiet: Site[];
  /** defenders per side at the stop, by name */
  defenders: Partial<Record<string, string[]>>;
  score: { attack: number; defend: number };
  /** seconds left on the round clock when the spike went down */
  plantLeft: number;
  how: string; // "defused" | "detonated" | "elimination" | ...
  attackersWon: boolean;
  /** what the similar rounds said */
  footage: { site: Site; agree: number; of: number };
};

export type Cell = [number, number]; // [planted there anyway, quiet rounds]
export type QuietTable = Record<string, Partial<Record<string, Record<string, Cell>>>>;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const word = (n: number) => WORDS[n] ?? String(n);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
export const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.round(Math.max(0, s)) % 60).padStart(2, "0")}`;

/** Rounds where the spike went to a quiet site. */
export const hits = (rs: EndRound[]) => rs.filter((r) => r.quiet.includes(r.site));

/** The large round: the last hit; else the last round with a quiet side; else the last round. */
export function heroIndex(rs: EndRound[]): number {
  const last = (f: (r: EndRound) => boolean) => rs.map(f).lastIndexOf(true);
  const h = last((r) => r.quiet.includes(r.site));
  if (h >= 0) return h;
  const q = last((r) => r.quiet.length > 0);
  return q >= 0 ? q : rs.length - 1;
}

/** The quiet site whose chips are counted: more defenders on it, then the site planted, then map order. */
export function countSite(r: EndRound, mapOrder: Site[]): Site | null {
  if (!r.quiet.length) return null;
  const d = (q: Site) => r.defenders[q]?.length ?? 0;
  return [...r.quiet].sort((a, b) => d(b) - d(a) || Number(b === r.site) - Number(a === r.site) || mapOrder.indexOf(a) - mapOrder.indexOf(b))[0];
}

/** One round from winning the map: 13 wins, by two in overtime. */
export const mapPoint = (r: EndRound) => r.score.attack >= 12 && r.score.attack > r.score.defend;

export function headline(rs: EndRound[], siteCount: number): string {
  const h = hits(rs);
  if (h.length === 1) return `${h[0].site} was quiet. They planted ${h[0].site}.`;
  if (h.length > 1) return `They hit the quiet side ${h.length === 2 ? "twice" : `${word(h.length)} times`}.`;
  const quiet = rs.filter((r) => r.quiet.length > 0).length;
  // "every time" needs more than one round to mean anything
  if (rs.length > 1 && quiet === rs.length) return siteCount > 2 ? "The quiet sites stayed quiet." : "One side was quiet. Every time.";
  if (quiet >= 2) return "The quiet side stayed quiet.";
  const right = rs.filter((r) => r.footage.site === r.site).length;
  return `The footage read ${right} of ${rs.length}.`;
}

export type Context = { mapName: string; attack: string; defend: string; siteCount: number; mapOrder: Site[]; share: (site: Site) => number | null };

/** The heading and the text beside the large table. */
export function aside(rs: EndRound[], c: Context): { heading: string; text: string[] } {
  const hero = rs[heroIndex(rs)];
  const hit = hero.quiet.includes(hero.site);
  if (!hit) {
    const k = rs.filter((r) => r.quiet.length > 0).length;
    const other = c.siteCount > 2 ? "somewhere else" : "to the other side";
    const text: string[] = [];
    if (k === 0) text.push("No round had a quiet side at 1:20.");
    else if (k === rs.length) text.push(rs.length === 1 ? `The spike went ${other}.` : `The spike went ${other} all ${word(rs.length)} times.`);
    else text.push(k === 1 ? `In the one round with a quiet side, the spike went ${other}.` : `In the ${word(k)} rounds with a quiet side, the spike went ${other} every time.`);
    const q = countSite(hero, c.mapOrder);
    const there = q ? hero.defenders[q]?.length ?? 0 : 0;
    if (q && there >= 3) {
      const alive = Object.values(hero.defenders).reduce((a, v) => a + (v?.length ?? 0), 0);
      text.push(`${mapPoint(hero) ? "At map point" : `In round ${hero.n}`}, ${c.defend} still had ${word(there)} of their ${word(alive)} on ${q}.`);
    }
    return { heading: "At 1:20, find the quiet side.", text };
  }
  const s = hero.site;
  const share = c.share(s);
  const f = hero.footage;
  const kept = hero.defenders[s] ?? [];
  const end = hero.how === "defused" ? `${c.defend} defused it and won the round`
    : hero.how === "detonated" ? "it went off"
    : hero.attackersWon ? `${c.attack} won the round` : `${c.defend} won the round`;
  return {
    heading: share !== null && share >= 0.15 ? `On ${c.mapName}, quiet isn't safe.` : "Quiet isn't always safe.",
    text: [
      f.agree === f.of ? `All ${word(f.of)} similar rounds said ${f.site}.` : `${cap(word(f.agree))} of the ${word(f.of)} similar rounds said ${f.site}.`,
      kept.length ? `${c.defend} kept ${list(kept)} on ${s} anyway.` : `${c.defend} had nobody there.`,
      `${c.attack} planted there with ${clock(hero.plantLeft)} left, and ${end}.`,
    ],
  };
}

/** Quiet sites with enough rounds to compare (brief: at least 60). */
export const COMPARE_MIN = 60;

/**
 * Two rows under "Quiet at 1:20, planted there anyway". With no hit: this site, then the
 * site planted most often anyway. With a hit: the site planted least often, then this one.
 */
export function comparison(table: QuietTable, map: string, site: Site, hit: boolean, at = "1:20"): { map: string; site: string; v: Cell }[] {
  const here = table[map]?.[site]?.[at];
  if (!here) return [];
  const cells = Object.entries(table).flatMap(([m, S]) => Object.entries(S).flatMap(([q, C]) => {
    const v = C?.[at];
    return v && v[1] >= COMPARE_MIN && !(m === map && q === site) ? [{ map: m, site: q, v }] : [];
  }));
  if (!cells.length) return [{ map, site, v: here }];
  const share = (x: { v: Cell }) => x.v[0] / x.v[1];
  const pick = cells.reduce((a, b) => (hit ? share(b) < share(a) : share(b) > share(a)) ? b : a);
  const mine = { map, site, v: here };
  return hit ? [pick, mine] : [mine, pick];
}
