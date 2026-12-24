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

export interface Drill {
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
  /** at the stop: living attackers on each side and in mid, the quiet sites (nobody there), the defenders on each side by name */
  atStop: {
    there: Partial<Record<Site | "Mid", number>>;
    quiet: Site[];
    defenders: Record<string, string[]>;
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
}
