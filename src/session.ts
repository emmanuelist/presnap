// Sessions: rounds played in a row. The pipeline sets the order (index.json);
// the app only finds where to start and remembers what the player did.

import type { Drill, MapData, Site } from "./types";

export interface SessionInfo {
  id: string;
  /** match: one match on one map (chosen by hand, or a match Cloud9 defended); team: one team's rounds on a map;
   *  stay: one team's attack on one map in one match, for the stay-or-leave drill */
  kind: "match" | "team" | "stay";
  map: string;
  attack: string;
  defend?: string;
  date?: string;
  part?: number;
  parts?: number;
  /** the hosted demo carries only public sessions (the data licence allows small excerpts) */
  public: boolean;
  drills: string[];
}

export interface IndexEntry {
  id: string;
  /** which question the round asks: call the site, or stay or leave */
  kind: "call" | "stay";
  session: string;
  map: string;
  attack: string;
  defend: string;
  round: number;
  date: string;
  score: { attack: number; defend: number };
}

/** What the player did on one round. Part B of the plan shows these. */
export interface RoundRecord {
  drill: string;
  call: Site;
  right: boolean;
  /** from the tape stopping to the key press */
  ms: number;
  planted: Site;
}

/** What the player did on one stay-or-leave round. There is no right answer, only what they chose. */
export interface StayRecord {
  drill: string;
  /** true stay, false leave */
  stay: boolean;
  /** from the tape stopping to the key press */
  ms: number;
  /** the spike went to the quiet side */
  came: boolean;
  /** what the real defender did */
  did: "stayed" | "left" | "died";
  /** attackers in mid: 0 none, 1 one or two, 2 three or more */
  group: 0 | 1 | 2;
}

export type AnyRecord = RoundRecord | StayRecord;
export const isStayRecord = (r: AnyRecord): r is StayRecord => "stay" in r;

/** Where a link starts: ?drill= opens that round inside its session, ?session= a session's first round. */
export function pickStart(sessions: SessionInfo[], search: string, played: (id: string) => number = () => 0) {
  const q = new URLSearchParams(search);
  const drill = q.get("drill");
  const byDrill = drill ? sessions.find((s) => s.drills.includes(drill)) : undefined;
  if (byDrill) return { session: byDrill, index: byDrill.drills.indexOf(drill!) };
  // ?rehearse: the next match to play, the first not yet played to its end
  const next = q.has("rehearse") ? sessions.find((s) => played(s.id) < s.drills.length) : undefined;
  const session = next ?? sessions.find((s) => s.id === q.get("session")) ?? sessions[0];
  // a reload carries on from the first round not yet played
  return { session, index: Math.min(played(session.id), session.drills.length - 1) };
}

const KEY = (id: string) => `presnap:session:${id}`;

export function loadRecords(sessionId: string, store: Pick<Storage, "getItem"> = sessionStorage): AnyRecord[] {
  try {
    const v = JSON.parse(store.getItem(KEY(sessionId)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveRecords(sessionId: string, records: AnyRecord[], store: Pick<Storage, "setItem"> = sessionStorage) {
  try {
    store.setItem(KEY(sessionId), JSON.stringify(records));
  } catch {
    // storage full or blocked: the session still plays, it just won't survive a reload
  }
}

/** The first call on a round counts; playing it again doesn't change the record. */
export function addRecord<T extends AnyRecord>(records: T[], r: T): T[] {
  return records.some((x) => x.drill === r.drill) ? records : [...records, r];
}

/** Fetches drills and maps once each, so the next round can load during this one. */
export function makeCache(get: <T>(path: string) => Promise<T>) {
  const drills = new Map<string, Promise<Drill>>();
  const maps = new Map<string, Promise<MapData>>();
  const map = (name: string) => {
    if (!maps.has(name)) maps.set(name, get<MapData>(`/derived/map-${name}.json`));
    return maps.get(name)!;
  };
  return async (id: string): Promise<{ drill: Drill; map: MapData }> => {
    if (!drills.has(id)) drills.set(id, get<Drill>(`/derived/drill-${id}.json`));
    const drill = await drills.get(id)!;
    return { drill, map: await map(drill.map) };
  };
}
