// Shapes of the files pipeline/build.py writes. Coordinates are [0,1] screen
// space with the attacker spawn at the bottom.

export type XY = [number, number];
export type Site = "A" | "B" | "C";
export type Counts = Partial<Record<Site, number>>;

export interface DrillPlayer {
  id: string;
  name: string;
  agent: string | null;
  team: string;
  side: "attack" | "defend";
}

export interface RoundLabel {
  series: string;
  round: number;
  opponent: string;
  event: string;
  stage: string;
  date: string;
}

/** What every round's file carries, whichever question it asks. */
export interface RoundFile {
  id: string;
  /** the set of drills this one is played in, in round order */
  session: string | null;
  map: string;
  mapName: string;
  attack: { id: string; name: string };
  defend: { id: string; name: string };
  source: RoundLabel & {
    game: number | null;
    /** when the match was scheduled (ISO): "before this match" means earlier than this */
    start?: string;
    score: { attack: number; defend: number };
    loadout: { attack: number; defend: number };
  };
  tapeStart: number;
  freezeAt: number;
  roundClock: number;
  end: number;
  players: DrillPlayer[];
  tracks: Record<string, [number, number, number][]>;
  kills: { t: number; killer: string; victim: string; weapon: string | null; at: XY | null }[];
  abilities: { t: number; player: string; ability: string; at: XY }[];
  plant: { t: number; player: string; site: Site; at: XY };
  outcome: { winner: string; attackersWon: boolean; how: "detonated" | "defused" | "elimination" | "time"; end: number };
  lookAtFreeze: { name: string; where: string }[];
  /** at the stop: living attackers on each side and in mid, the quiet sites (nobody there), the defenders on each side by name */
  atStop: {
    there: Partial<Record<Site | "Mid", number>>;
    quiet: Site[];
    defenders: Record<string, string[]>;
  };
}

/** [how many, of how many] */
export type Cell = [number, number];

/** The second drill: nobody attacks your side. Stay, or leave and help? */
export interface StayInfo {
  /** the quiet side this round asks about */
  site: Site;
  /** living defenders on that side at the stop, you among them */
  here: number;
  /** the defender nearest the site: you */
  you: { id: string; name: string };
  /** living attackers in mid at the stop, and the group: 0 none, 1 one or two, 2 three or more */
  mid: number;
  group: 0 | 1 | 2;
  /** what that defender really did, read at `at`: 15 s after the stop, or at the plant */
  did: "stayed" | "left" | "died";
  at: number;
  /** earlier planted rounds with this site quiet: planted there anyway, overall and by mid group */
  all: Cell;
  byMid: [Cell, Cell, Cell];
  matches: number;
  /** earlier rounds, planted or not: how often the nearest defender stayed, by mid group */
  prosByMid: [Cell, Cell, Cell];
}

export interface StayDrill extends RoundFile {
  stay: StayInfo;
}

/** Call the site: the round, the similar rounds and the counts. */
export interface Drill extends RoundFile {
  stay?: undefined;
  evidence: {
    baseRate: { counts: Counts; rounds: number; series: number };
    /** left off three-site maps for now */
    rule: {
      id: string;
      applies: boolean;
      yes: Counts;
      no: Counts;
      rounds: number;
      series: number;
      matches: (RoundLabel & { site: Site })[];
    } | null;
    /** nearest first; each frozen at its own stop. `attack` is the team that attacked in it: any team */
    lookalikes: (RoundLabel & { attack: string; site: Site; stop: number; positions: XY[]; plant: { at: XY; t: number }; distance: number })[];
    /** per site: earlier rounds with the same number of living attackers there at the stop (4 and 5 together), and how many planted there */
    countThem: Partial<Record<Site, { there: number; planted: number; of: number }>>;
    tell: { player: string; where: string; counts: Counts } | null;
    /** series ids of the earlier matches the counts come from, oldest first */
    earlier: string[];
  };
  /** the drill rule, which never looks at the result */
  selection: {
    passes: boolean;
    checks: Record<string, boolean>;
    agree: number;
    of: number;
    earlierMatches: number;
    earlierRounds: number;
    /** distinct matches among the similar rounds, and how many of them were this team's own */
    matches: number;
    own: number;
    byMatch: Record<string, number>;
  };
  method: Record<string, string>;
}

export type AnyDrill = Drill | StayDrill;
export const isStay = (d: AnyDrill): d is StayDrill => d.stay != null;

export interface MapData {
  map: string;
  name: string;
  grid: { n: number; data: string };
  /** finer traffic grid for the slab (optional: older map files lack it) */
  fine?: { n: number; data: string };
  /** `letter`: where the site's letter always sits (pipeline/letters.py) */
  sites: { super: string; region: string; at: XY; letter?: XY }[];
  callouts: { super: string; region: string; at: XY }[];
  provenance: { samples: number; rounds: number; series: number; callouts: string };
  /** the model's lift: Int16 x scale, n x n, base64 (pipeline/floor.mjs); older map files lack it */
  ground?: { tilt: number; margin?: number; perUnit?: number; n: number; scale: number; lift: string; exaggerated: number; reliefUnits: number };
}
