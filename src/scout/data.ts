// The scouting page's data and words (job 4). Pages come from pipeline/scout.py; tested in data.test.ts.

import { agentName, cap } from "../table/panels";

export type Pair = [number, number];
export type XY = [number, number];
export type Half = "defender" | "attacker";

export interface Stack { at: XY; before: number; after: number; main: boolean; place: string }
/** with: the team the player was with then, when it was another team (they changed team since) */
export interface MatchRounds { series: string; date: string; opp: string; with?: string; rounds: boolean[]; match: boolean }
export interface Finding {
  side: Half; player: string; agent: string; ability: string; official: string; place: string;
  before: Pair; matches: number; others: Pair; expect: number | null; expectFrom: Pair; band: Pair;
  /** the night itself: rounds at the spot, rounds used (null for all footage) */
  then: Pair | null;
  /** casts at the spot in the buy phase, of all casts there; the middle cast's seconds from barrier drop */
  buy: Pair; median: number | null;
  at: XY; aim: XY | null; spread: number | null; stacks: Stack[]; by: MatchRounds[];
}
export interface OpSpot { at: XY; side: string; place: string; match: boolean }
export interface Operator {
  player: string; before: Pair; withOne: Pair; expect: number | null; expectFrom: Pair;
  then: Pair | null; matchRounds: number; spots: [OpSpot[], OpSpot[]];
}
export interface Page {
  team: { id: string; name: string; slug: string; full: string }; map: string; series: string | null; date: string | null; opponent: string | null;
  upTo?: string;
  earlier: { series: string; date: string; opp: string }[];
  five: { player: string; agent: string | null }[];
  played: { player: string; agent: string }[] | null;
  findings: Finding[]; operator: Operator | null;
  leftOut: { weaker: Pair; shared: Pair };
}
export interface Night { series: string; date: string; opp: string; findings: number }
export interface Team { id: string; name: string; slug: string; maps: Record<string, Night[]> }
export interface Honesty { findings: number; rounds: number; said: number; cameBack: number; plain: number; miss: number }
/** The two competitions, read apart (pipeline/parse.py): VCT Americas 2025 and Game Changers NA. */
export type Comp = "vct" | "gc";
export const COMP_NAME: Record<Comp, string> = { vct: "VCT Americas 2025", gc: "Game Changers NA" };
const DIR: Record<Comp, string> = { vct: "/derived", gc: "/derived/gc" };
/** One competition's index: its teams and its own season totals. */
export interface ScoutIndex { comp: Comp; teams: Team[]; focus: string; upTo: string; pages: number; honesty: Honesty; operatorSpot: Pair | null }
/** Every competition there is data for, VCT first; Game Changers only when its files are there. */
export interface Scouting { seasons: ScoutIndex[] }

const get = async <T,>(path: string): Promise<T> => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json() as Promise<T>;
};
export async function loadIndex(): Promise<Scouting> {
  const [vct, gc] = await Promise.all([get<Omit<ScoutIndex, "comp">>(`${DIR.vct}/scout.json`), get<Omit<ScoutIndex, "comp">>(`${DIR.gc}/scout.json`).catch(() => null)]);
  return { seasons: [{ ...vct, comp: "vct" }, ...(gc ? [{ ...gc, comp: "gc" as const }] : [])] };
}
/** The competition a team's address belongs to (no team slug is in both). */
export const seasonOf = (s: Scouting, slug: string) => s.seasons.find((x) => x.teams.some((t) => t.slug === slug)) ?? s.seasons[0];
export const loadPage = (key: string, comp: Comp = "vct") => get<Page>(`${DIR[comp]}/scout/${key}.json`);
export const repeatsFile = (comp: Comp) => `${DIR[comp]}/repeats.json`;

// ── words ───────────────────────────────────────────────────────────────────

/** ability -> [the sentence, the label on the table] */
export const WORDS: Record<string, [string, string]> = {
  trapwire: ["sets the trapwire from", "trapwire"], "cyber-cage": ["throws a cage from", "cage"], spycam: ["sets the camera from", "camera"],
  alarmbot: ["sets the alarmbot from", "alarmbot"], turret: ["sets the turret from", "turret"], nanoswarm: ["throws the nanoswarm from", "nanoswarm"],
  shear: ["sets the wall trap from", "wall trap"], razorvine: ["throws razorvine from", "razorvine"], "arc-rose": ["sets the flash from", "flash"],
  trademark: ["sets the trap from", "trap"], "sonic-sensor": ["sets the sound sensor from", "sound sensor"], "barrier-mesh": ["throws the barrier from", "barrier"],
  gravnet: ["throws the net from", "net"], "toxic-screen": ["puts the smoke wall up from", "smoke wall"], "poison-cloud": ["throws the smoke orb from", "smoke orb"],
  "snake-bite": ["throws the acid from", "acid"], "recon-bolt": ["fires the recon arrow from", "recon arrow"], "shock-bolt": ["fires the shock arrow from", "shock arrow"],
  "owl-drone": ["flies the drone from", "drone"], "stealth-drone": ["flies the drone from", "drone"], haunt: ["throws the eye from", "eye"],
  prowler: ["sends a prowler from", "prowler"], seize: ["throws the tether from", "tether"], "special-delivery": ["throws the sticky grenade from", "sticky grenade"],
  flashpoint: ["flashes from", "flash"], "flash-drive": ["flashes from", "flash"], "guiding-light": ["flashes from", "flash"], blindside: ["flashes from", "flash"],
  curveball: ["flashes from", "flash"], "fault-line": ["stuns from", "stun"], "relay-bolt": ["stuns from", "stun"], aftershock: ["fires aftershock from", "aftershock"],
  paranoia: ["blinds from", "blind"], "zero-point": ["throws the knife from", "knife"], "frag-ment": ["throws the grenade from", "grenade"],
  "paint-shells": ["throws the grenade from", "grenade"], "boom-bot": ["sends the boom bot from", "boom bot"], trailblazer: ["sends the tiger from", "tiger"],
  wingman: ["sends Wingman from", "Wingman"], dizzy: ["throws Dizzy from", "Dizzy"], "mosh-pit": ["throws the mosh pit from", "mosh pit"],
  "slow-orb": ["throws the slow from", "slow"], saturate: ["throws the slow from", "slow"], "barrier-orb": ["puts the wall up from", "wall"],
  "high-tide": ["puts the water wall up from", "water wall"], cascade: ["sends the wave from", "wave"], cove: ["throws the water shield from", "water shield"],
  undercut: ["fires undercut from", "undercut"], contingency: ["sends the shield wall from", "shield wall"], incendiary: ["fires the incendiary from", "incendiary"],
  "hot-hands": ["throws the fire from", "fire"], blaze: ["puts the fire wall up from", "fire wall"], meddle: ["throws the decay from", "decay"],
  leer: ["throws the eye from", "eye"],
};
/** Walls reach further than a throw: the direction they faced is drawn longer for these. */
export const WALLS = new Set(["toxic-screen", "high-tide", "blaze", "barrier-orb", "contingency", "cascade"]);

/** "Defender Side Spawn" reads "their spawn" when they defend. */
export const placeWords = (place: string, side: Half) => (side === "defender" && place === "Defender Side Spawn" ? "their spawn" : place);

/** "s0m puts the smoke wall up from A Sewer"; anything new: "uses {official name} from". */
export function sentence(f: Pick<Finding, "player" | "ability" | "official" | "place" | "side">) {
  const w = WORDS[f.ability]?.[0] ?? `uses ${f.official} from`;
  return `${f.player} ${w} ${placeWords(f.place, f.side)}`;
}

/** "s0m, smoke wall" */
export const label = (f: Pick<Finding, "player" | "ability" | "official">) => `${f.player}, ${WORDS[f.ability]?.[1] ?? f.official}`;

/** The strip's title: "s0m, smoke wall (Toxic Screen) from A Sewer"; the game's name only when it differs ("skuba, alarmbot from A Site") */
export function stripTitle(f: Finding) {
  const thing = WORDS[f.ability]?.[1];
  const name = !thing ? f.official : thing.toLowerCase() === f.official.toLowerCase() ? thing : `${thing} (${f.official})`;
  return `${f.player}, ${name} from ${placeWords(f.place, f.side)}`;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * The small line under a sentence: the agent, then when. "Viper, and nobody else does" when none of
 * more than 50 other rounds used the spot; "before the barriers drop" when two thirds or more of the
 * casts there came in the buy phase; "as the barriers drop" within 3 s of it; else "around 1:25".
 */
export function whenLine(f: Pick<Finding, "agent" | "others" | "buy" | "median">) {
  const a = agentName(f.agent);
  if (f.others[0] === 0 && f.others[1] > 50) return `${a}, and nobody else does`;
  if (f.buy[1] && f.buy[0] * 3 >= f.buy[1] * 2) return `${a}, before the barriers drop`;
  if (f.median === null) return a;
  if (Math.abs(f.median) <= 3) return `${a}, as the barriers drop`;
  return `${a}, around ${clock(Math.round((100 - f.median) / 5) * 5)}`;
}

/** Expect as "7 in 10": a tenth, half up. */
export const tenths = (x: number | null) => (x === null ? null : Math.floor(x * 10 + 0.5 + 1e-9));

export const plural = (n: number, w: string, ws = `${w}s`) => `${n} ${n === 1 ? w : ws}`;

/** When this half has no habits and the other has some: where to look instead, "2 habits when they attack". */
export function otherHalf(findings: Finding[], half: Half): { half: Half; words: string } | null {
  if (findings.some((f) => f.side === half)) return null;
  const other: Half = half === "defender" ? "attacker" : "defender";
  const n = findings.filter((f) => f.side === other).length;
  return n ? { half: other, words: `${plural(n, "habit")} when they ${other === "defender" ? "defend" : "attack"}` } : null;
}

/** "Left out: 3 weaker habits and 1 that most teams share." */
export function leftOutWords(weaker: number, shared: number) {
  const parts = [weaker ? plural(weaker, "weaker habit") : "", shared ? `${shared} that most teams share` : ""].filter(Boolean);
  if (weaker === 0 && shared) parts[0] = `${plural(shared, "habit")} that most teams share`;
  return parts.length ? `Left out: ${parts.join(" and ")}.` : "";
}

/** Where the Operator stood: "In 18 rounds on Haven: A Long 4, B Site 4, C Site 4 and 5 other spots." */
export function operatorWords(spots: OpSpot[], map: string) {
  const z = spots.filter((p) => !p.match);
  if (!z.length) return `No round on ${cap(map)} yet.`;
  const n = new Map<string, number>();
  for (const p of z) n.set(placeWords(p.place, "defender"), (n.get(placeWords(p.place, "defender")) ?? 0) + 1);
  const top = [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const more = top.length - 3;
  return `In ${plural(z.length, "round")} on ${cap(map)}: ${top.slice(0, 3).map(([k, v]) => `${k} ${v}`).join(", ")}${more > 0 ? ` and ${plural(more, "other spot")}` : ""}.`;
}

/** "A 8   C 7   B 3": rounds by side. */
export function bySide(spots: OpSpot[]) {
  const n = new Map<string, number>();
  for (const p of spots) n.set(p.side, (n.get(p.side) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const longDate = (d: string) => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
export const shortDate = (d: string) => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)}`;

/** "2 Sep 2026": the top line's date on a phone, so it stays on one line with its arrow. */
export const shortYearDate = (d: string) => `${shortDate(d)} ${d.slice(0, 4)}`;

/** The top line: whose night it is. */
export function topLine(p: Pick<Page, "team" | "series" | "date" | "opponent" | "upTo">, focus: string, short = false) {
  const day = short ? shortYearDate : longDate;
  if (!p.series || !p.date) return `Every match so far, up to ${day(p.upTo ?? "")}`;
  if (p.team.id === focus) return `What ${p.opponent} could know the night before, ${day(p.date)}`;
  return `The night before ${p.opponent} v ${p.team.name}, ${day(p.date)}`;
}

// ── addresses ───────────────────────────────────────────────────────────────

export interface Address { team: string; map: string; night: string; half: Half; pick: number | "op" | null; shown: boolean; win: 0 | 1 }
export const DEFAULT_PAGE = "nrg.haven.2843069";

/** A loaded page's own address key; Opponents remembers a key only when the page it names has loaded. */
export const keyOf = (p: Pick<Page, "team" | "map" | "series">) => `${p.team.slug}.${p.map}.${p.series ?? "all"}`;

/** ?scout=nrg.haven.2843069&half=attacker&pick=2&shown=1 */
export function readAddress(search: string, fallback = DEFAULT_PAGE): Address {
  const q = new URLSearchParams(search);
  const [team, map, night] = (q.get("scout") || fallback).split(".");
  const p = q.get("pick");
  return {
    team: team ?? "", map: map ?? "", night: night ?? "all",
    half: q.get("half") === "attacker" ? "attacker" : "defender",
    pick: p === "op" ? "op" : p !== null && /^\d+$/.test(p) ? +p : null,
    shown: q.get("shown") === "1", win: q.get("win") === "1" ? 1 : 0,
  };
}

export function writeAddress(a: Address) {
  const q = new URLSearchParams({ scout: `${a.team}.${a.map}.${a.night}` });
  if (a.half === "attacker") q.set("half", "attacker");
  if (a.pick !== null) q.set("pick", String(a.pick));
  if (a.win) q.set("win", "1");
  if (a.shown) q.set("shown", "1");
  return `?${q.toString().replace(/%2C/g, ",")}`;
}

/** Changing the map stays on the same night when the team played that map that night, else its latest night. */
export function nightOn(team: Team, map: string, night: string): string {
  const nights = team.maps[map] ?? [];
  if (nights.some((n) => n.series === night)) return night;
  return nights.at(-1)?.series ?? "all";
}

/** Changing the team keeps the map if it has one there, else its map with the most nights; then nightOn. */
export function pageFor(team: Team, map: string, night: string): string {
  const m = team.maps[map] ? map : Object.keys(team.maps).sort((a, b) => (team.maps[b].length - team.maps[a].length) || a.localeCompare(b))[0];
  return `${team.slug}.${m}.${nightOn(team, m, night)}`;
}

/** The five beside the rows: the likely five, or once shown who played, with a new player or a new agent marked. */
export function fiveMarks(p: Pick<Page, "five" | "played">, shown: boolean): { player: string; agent: string | null; mark: "" | "new" | "agent" }[] {
  if (!shown || !p.played) return p.five.map((x) => ({ ...x, mark: "" }));
  return p.played.map((x) => {
    const was = p.five.find((y) => y.player === x.player);
    return { ...x, mark: !was ? "new" : was.agent !== x.agent ? "agent" : "" };
  });
}

/** Expect, as the panel and the labels say it: "7 in 10", or "too early" under 50 earlier rounds. */
export const expectWords = (x: number | null) => { const t = tenths(x); return t === null ? "too early" : `${t} in 10`; };
