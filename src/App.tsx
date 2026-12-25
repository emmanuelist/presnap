import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addRecord, isStayRecord, loadRecords, makeCache, pickStart, saveRecords,
  type AnyRecord, type IndexEntry, type RoundRecord, type SessionInfo,
} from "./session";
import type { Method } from "./table/panels";
import { TableScreen, type Progress } from "./table/TableScreen";
import { EndScreen } from "./end/EndScreen";
import { QuietPage } from "./quiet/QuietPage";
import { StayEnd } from "./stay/StayEnd";
import { Library } from "./library/Library";
import { ScoutPage } from "./scout/ScoutPage";
import { RepeatsPage, type Repeats } from "./scout/Repeats";
import { DEFAULT_PAGE, loadIndex as loadScoutIndex, loadPage, repeatsFile, seasonOf, type Comp, type Page, type Scouting } from "./scout/data";
import { FindPage } from "./find/FindPage";
import { takeBoot } from "./boot";
import { Shell } from "./Shell";
import { DEMO, type DemoInfo } from "./demo";
import { NotHere } from "./NotHere";
import { addMine } from "./stay/mine";
import { markPlayed } from "./name";
import { revealSpeed, skips } from "./table/reveal";
import { clockAt, formatClock } from "./tape";
import { useTape } from "./useTape";
import { isStay, type AnyDrill, type Drill, type MapData, type Site, type StayDrill } from "./types";

// brief -> rolling -> call -> reveal (the real round plays on) -> verdict (on the
// table, at the plant) -> rewind (back to the freeze) -> landing (the similar
// rounds land) -> result -> the next round, or after the last one, the end of the match
type Phase = "brief" | "rolling" | "call" | "reveal" | "verdict" | "rewind" | "landing" | "result";
const AFTER_PLANT = 0.4; // the planter's dot settles on the spot
const VERDICT_MS = 2000;
const REWIND_MS = 1000;
const NEXT_ROLLS_MS = 1500; // a session's later rounds show their score, then roll by themselves

interface Index { drills: IndexEntry[]; sessions: SessionInfo[]; method?: Method; demo?: DemoInfo }
type Round = { drill: AnyDrill; map: MapData };

const get = async <T,>(path: string): Promise<T> => {
  // the demo's boot script may already have asked (src/boot.ts)
  const r = await (takeBoot(path) ?? fetch(path));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json() as Promise<T>;
};

export function App() {
  // ?quiet=ascent-A: the quiet sites page, which needs no drill
  const q = useMemo(() => new URLSearchParams(window.location.search), []);
  // ?library: every drill by opponent and map
  if (q.has("library")) return <LibraryRoute />;
  if (q.has("scout")) return <ScoutRoute />;
  if (q.has("repeats")) return <RepeatsRoute />;
  if (q.has("find")) return <FindRoute pageKey={q.get("find") || DEFAULT_PAGE} />;
  return q.has("quiet") ? <QuietRoute /> : <Drills />;
}

type Spots = Record<string, { nextMatch: [number, number] }>;

function ScoutRoute() {
  const [ix, setIx] = useState<Scouting | null>(null);
  const [repeats, setRepeats] = useState<Partial<Record<Comp, Spots>>>({});
  const [error, setError] = useState(false);
  useEffect(() => {
    loadScoutIndex().then((s) => {
      setIx(s);
      // each competition's own season numbers (the Operator's usual spot)
      for (const x of s.seasons) get<Spots>(repeatsFile(x.comp)).then((r) => setRepeats((o) => ({ ...o, [x.comp]: r }))).catch(() => {});
    }).catch(() => setError(true));
  }, []);
  const getMap = useCallback((name: string) => get<MapData>(`/derived/map-${name}.json`), []);
  if (error) return <Shell><p className="state state-error" role="alert">No scouting data found. Run <code>npm run data</code>, then reload.</p></Shell>;
  if (!ix) return <Shell><p className="state">Loading the opponents…</p></Shell>;
  return <ScoutPage scouting={ix} getMap={getMap} repeats={repeats} />;
}

/** Rehearse the spots: `?find=nrg.haven.2843069` */
function FindRoute({ pageKey }: { pageKey: string }) {
  const [data, setData] = useState<[Page, MapData] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    loadScoutIndex().then((s) => loadPage(pageKey, seasonOf(s, pageKey.split(".")[0]).comp))
      .then((p) => get<MapData>(`/derived/map-${p.map}.json`).then((m) => setData([p, m]))).catch(() => setError(true));
  }, [pageKey]);
  if (error && DEMO) return <NotHere />;
  if (error) return <Shell><p className="state state-error" role="alert">No page called {pageKey}. Open one from <a href="?scout">Opponents</a>.</p></Shell>;
  if (!data) return <Shell><p className="state">Loading the night before…</p></Shell>;
  return <FindPage pageKey={pageKey} page={data[0]} map={data[1]} />;
}

function RepeatsRoute() {
  const [data, setData] = useState<[Scouting, Repeats, Repeats | null] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    // the second test (Game Changers) only when its files are there
    Promise.all([loadScoutIndex(), get<Repeats>(repeatsFile("vct")), get<Repeats>(repeatsFile("gc")).catch(() => null)]).then(setData).catch(() => setError(true));
  }, []);
  if (error) return <Shell><p className="state state-error" role="alert">No scouting data found. Run <code>npm run data</code>, then reload.</p></Shell>;
  if (!data) return <Shell><p className="state">Loading…</p></Shell>;
  return <RepeatsPage scouting={data[0]} repeats={data[1]} second={data[2]} />;
}

function LibraryRoute() {
  const [ix, setIx] = useState<Index | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { get<Index>("/derived/index.json").then(setIx).catch((e: Error) => setError(e.message)); }, []);
  if (error) return <Shell><p className="state state-error" role="alert">No drill data found. Run <code>npm run data</code>, then reload.</p></Shell>;
  if (!ix) return <Shell><p className="state">Loading the library…</p></Shell>;
  return <Library entries={ix.drills} sessions={ix.sessions} demo={ix.demo} />;
}

function QuietRoute() {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  useEffect(() => { get<Index>("/derived/index.json").then((ix) => setSessions(ix.sessions)).catch(() => {}); }, []);
  const getMap = useCallback((name: string) => get<MapData>(`/derived/map-${name}.json`), []);
  return <QuietPage sessions={sessions} getMap={getMap} />;
}

function Drills() {
  const fetchRound = useMemo(() => makeCache(get), []);
  const [index, setIndex] = useState<Index | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [at, setAt] = useState(0);
  const [round, setRound] = useState<Round | null>(null);
  const [records, setRecords] = useState<AnyRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  // the end of a match: every round of the session, loaded for the summary
  const [ended, setEnded] = useState<Round[] | null>(null);
  const [notHere, setNotHere] = useState(false);

  // the pipeline sets the play order; a link may name a session or a round (?session=, ?drill=)
  useEffect(() => {
    (async () => {
      const ix = await get<Index>("/derived/index.json");
      // the demo holds only some rounds: an address it doesn't have gets a kind page, not another round
      const ask = new URLSearchParams(window.location.search);
      if (DEMO && ((ask.has("drill") && !ix.sessions.some((s) => s.drills.includes(ask.get("drill")!)))
        || (ask.has("session") && !ix.sessions.some((s) => s.id === ask.get("session"))))) return setNotHere(true);
      const start = pickStart(ix.sessions, window.location.search, (id) => loadRecords(id).length);
      const first = await fetchRound(start.session.drills[start.index]);
      setIndex(ix);
      setSession(start.session);
      setAt(start.index);
      const played = loadRecords(start.session.id);
      setRecords(played);
      setRound(first);
      // a session already played to the end opens on its summary (unless a link names a round)
      if (!new URLSearchParams(window.location.search).has("drill") && start.session.drills.every((id) => played.some((r) => r.drill === id))) {
        markPlayed();
        setEnded(await Promise.all(start.session.drills.map((id) => fetchRound(id))));
      }
    })().catch((e: Error) => setError(e.message));
  }, [fetchRound]);

  // every screen has an address: the round while it plays, the session at its end (a reload keeps you there)
  useEffect(() => {
    if (!session) return;
    const q = ended ? `?session=${session.id}` : `?drill=${session.drills[at]}`;
    if (window.location.search !== q) window.history.replaceState(null, "", q);
  }, [session, at, ended]);

  // the next round loads during this one, so there is never a loading screen between rounds
  useEffect(() => {
    const next = session?.drills[at + 1];
    if (next) fetchRound(next).catch(() => {});
  }, [session, at, fetchRound]);

  const record = useCallback(
    (r: AnyRecord) => {
      if (!session) return;
      if (isStayRecord(r)) addMine(r.drill, { stay: r.stay, group: r.group, session: session.id });
      setRecords((prev) => {
        const out = addRecord(prev, r);
        saveRecords(session.id, out);
        return out;
      });
    },
    [session],
  );

  const end = useCallback(async () => {
    if (!session) return;
    markPlayed();
    setEnded(await Promise.all(session.drills.map((id) => fetchRound(id))));
  }, [session, fetchRound]);

  const nextSession = useMemo(() => {
    if (!index || !session) return null;
    return index.sessions[index.sessions.findIndex((s) => s.id === session.id) + 1] ?? null;
  }, [index, session]);
  const startNext = useCallback(async () => {
    if (!nextSession) return;
    const played = loadRecords(nextSession.id);
    const i = Math.min(played.length, nextSession.drills.length - 1);
    const r = await fetchRound(nextSession.drills[i]);
    window.history.replaceState(null, "", `?session=${nextSession.id}`);
    setSession(nextSession);
    setAt(i);
    setRecords(played);
    setRound(r);
    setEnded(null);
    window.scrollTo(0, 0);
  }, [nextSession, fetchRound]);

  const next = useCallback(async () => {
    if (!session || at + 1 >= session.drills.length) return;
    const r = await fetchRound(session.drills[at + 1]);
    setAt(at + 1);
    setRound(r);
  }, [session, at, fetchRound]);

  const progress = useMemo<Progress | null>(() => {
    if (!index || !session) return null;
    const labels: Progress["labels"] = {};
    for (const d of index.drills)
      if (d.session === session.id) labels[d.id] = { round: d.round, score: `${d.score.attack}–${d.score.defend}`, map: d.map, opponent: d.defend };
    return {
      index: at,
      total: session.drills.length,
      // stay or leave has no wrong: a round played is a full tick
      results: session.drills.map((id) => { const r = records.find((x) => x.drill === id); return r && (isStayRecord(r) || r.right); }),
      stay: session.kind === "stay",
      auto: at > 0,
      last: at === session.drills.length - 1,
      records: session.drills.map((id) => records.find((r) => r.drill === id)).filter((r): r is RoundRecord => !!r && !isStayRecord(r)),
      labels,
    };
  }, [index, session, at, records]);

  if (notHere) return <NotHere />;
  if (error)
    return (
      <Shell>
        <div className="state state-error" role="alert">
          <h1>No drill data found</h1>
          <p>
            Drills are built from the GRID data on this machine and never ship with the repo. Run{" "}
            <code>npm run data</code>, then reload.
          </p>
          <p className="muted">{error}</p>
        </div>
      </Shell>
    );
  if (!round || !progress) return <Shell><p className="state">Loading the tape…</p></Shell>;
  if (ended && session && session.kind === "stay")
    return <StayEnd rounds={ended.map((r) => ({ drill: r.drill as StayDrill, map: r.map }))} records={records.filter(isStayRecord)} next={nextSession} onNext={startNext} />;
  if (ended && session)
    return <EndScreen session={session} rounds={ended as EndRoundData[]} records={records.filter((r): r is RoundRecord => !isStayRecord(r))} next={nextSession} onNext={startNext} />;
  return (
    <DrillScreen key={round.drill.id} drill={round.drill} map={round.map} method={index?.method ?? null}
      progress={progress} onRecord={record} onNext={next} onEnd={end} />
  );
}

type EndRoundData = { drill: Drill; map: MapData };

function DrillScreen({ drill, map, method, progress, onRecord, onNext, onEnd }: {
  drill: AnyDrill; map: MapData; method: Method | null; progress: Progress;
  onRecord: (r: AnyRecord) => void; onNext: () => void; onEnd: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("brief");
  const [call, setCall] = useState<Site | null>(null);
  // stay or leave: true stay, false leave
  const [choice, setChoice] = useState<boolean | null>(null);
  const stay = isStay(drill) ? drill.stay : null;
  const cameWords = stay ? (drill.plant.site === stay.site ? "They came." : "Nobody came.") : "";
  const [announce, setAnnounce] = useState("");
  const stoppedAt = useRef(0); // when the tape stopped for the call, for the reading time

  const revealUntil = Math.min(drill.end, drill.plant.t + AFTER_PLANT);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const onStop = useCallback(
    (t: number) => {
      const p = phaseRef.current;
      if (p === "rolling" && t >= drill.freezeAt) {
        setPhase("call");
        stoppedAt.current = performance.now();
        setAnnounce(`Tape stopped at ${formatClock(drill.roundClock - drill.freezeAt)}. ${stay ? "Nobody's here. Stay or leave?" : "Call the site."}`);
      } else if (p === "result") {
        setAnnounce("End of the round.");
      } else if (p === "reveal") {
        setPhase("verdict");
        setAnnounce(`${drill.attack.name} planted ${drill.plant.site}. ${cameWords}`);
      }
    },
    [drill, cameWords],
  );
  const start = drill.tapeStart;
  const tape = useTape(onStop, start);

  const limit = phase === "result" ? drill.end : phase === "reveal" ? revealUntil : drill.freezeAt;
  const speedOn = revealSpeed(drill.freezeAt, drill.plant.t);

  const roll = useCallback(() => {
    setPhase("rolling");
    setCall(null);
    tape.setSpeed(2);
    tape.play(drill.freezeAt, tape.t >= drill.freezeAt ? start : undefined);
  }, [drill.freezeAt, tape, start]);

  // every round after a session's first opens on its first moment with its score, then rolls
  useEffect(() => {
    if (phase !== "brief" || !progress.auto) return;
    const id = setTimeout(roll, NEXT_ROLLS_MS);
    return () => clearTimeout(id);
  }, [phase, progress.auto, roll]);

  const rewatch = useCallback(() => {
    setPhase("rolling");
    tape.play(drill.freezeAt, start);
  }, [drill.freezeAt, start, tape]);

  // The call rolls the real round on at once, fast enough to reach the plant in about 8 s.
  const makeCall = useCallback(
    (s: Site) => {
      setCall(s);
      setPhase("reveal");
      setAnnounce(`You called ${s}. The round plays on.`);
      onRecord({ drill: drill.id, call: s, right: s === drill.plant.site, ms: Math.round(performance.now() - stoppedAt.current), planted: drill.plant.site });
      tape.setSpeed(speedOn);
      tape.play(revealUntil, drill.freezeAt);
    },
    [drill, revealUntil, tape, speedOn, onRecord],
  );
  const makeChoice = useCallback(
    (s: boolean) => {
      if (!stay) return;
      setChoice(s);
      setPhase("reveal");
      setAnnounce(`You ${s ? "stayed" : "left"}. The round plays on.`);
      onRecord({ drill: drill.id, stay: s, ms: Math.round(performance.now() - stoppedAt.current), came: drill.plant.site === stay.site, did: stay.did, group: stay.group });
      tape.setSpeed(speedOn);
      tape.play(revealUntil, drill.freezeAt);
    },
    [drill, stay, revealUntil, tape, speedOn, onRecord],
  );

  // The verdict holds, then the tape runs back to the freeze for the similar rounds.
  const { seek } = tape;
  const land = useCallback(() => {
    seek(drill.freezeAt);
    // stay or leave has no similar rounds: back at the stop, the answer
    if (stay) {
      setPhase("result");
      setAnnounce(`Back at the stop. ${cameWords} ${stay.you.name} ${stay.did === "died" ? "was killed" : stay.did}.`);
      return;
    }
    setPhase("landing");
    setAnnounce("Back at the freeze. The rounds that looked like this one land on the map.");
  }, [seek, drill.freezeAt, stay, cameWords]);
  useEffect(() => {
    if (phase === "verdict") {
      const id = setTimeout(() => setPhase("rewind"), VERDICT_MS);
      return () => clearTimeout(id);
    }
    if (phase !== "rewind") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return land();
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const f = Math.min(1, (now - t0) / REWIND_MS);
      const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      seek(revealUntil + (drill.freezeAt - revealUntil) * e);
      if (f < 1) raf = requestAnimationFrame(step);
      else land();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase, drill.freezeAt, revealUntil, seek, land]);

  // One fresh key press or a click on the table moves the reveal on a step:
  // to the plant, then the rewind, then the landing.
  const skip = useCallback(() => {
    const p = phaseRef.current;
    if (p === "reveal") {
      tape.pause();
      seek(revealUntil);
      setPhase("verdict");
      setAnnounce(`${drill.attack.name} planted ${drill.plant.site}. ${cameWords}`);
    } else if (p === "verdict") {
      setPhase("rewind");
    } else if (p === "rewind") {
      land();
    }
  }, [tape, seek, revealUntil, drill, land, cameWords]);

  const showResult = useCallback(() => {
    seek(revealUntil);
    tape.setSpeed(2);
    setPhase("result");
    setAnnounce(`The evidence. ${drill.attack.name} planted ${drill.plant.site}.`);
  }, [seek, revealUntil, tape, drill]);

  const restart = useCallback(() => {
    tape.pause();
    tape.seek(start);
    tape.setSpeed(2);
    setCall(null);
    setChoice(null);
    setPhase("brief");
    setAnnounce("Drill reset.");
  }, [tape, start]);

  const goNext = useCallback(() => {
    tape.pause();
    if (progress.last) onEnd();
    else onNext();
  }, [tape, progress.last, onNext, onEnd]);

  const togglePlay = useCallback(() => {
    if (tape.playing) return tape.pause();
    if (phase === "brief") return roll();
    if (phase === "result" && !stay) return tape.play(drill.end, tape.t >= drill.end ? revealUntil : undefined);
    if (phase === "rolling") tape.play(limit);
  }, [tape, phase, roll, limit, drill, revealUntil, stay]);

  // keyboard: Space rolls, then on the result moves to the next round; R rewatches or
  // plays the round again. The calls and the reveal's keys live on the table.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!skips(e)) return; // held keys and shortcuts never act
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      const k = e.key.toLowerCase();
      if (k === " " && !el.closest("button, summary")) {
        if (phase === "reveal" || phase === "verdict" || phase === "rewind" || phase === "landing") return;
        e.preventDefault();
        if (phase === "result") goNext();
        else togglePlay();
      } else if (k === "r" && (phase === "call" || phase === "rolling")) {
        rewatch();
      } else if (k === "r" && phase === "result") {
        restart();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, togglePlay, rewatch, restart, goNext]);

  // the stay answer sits back at the stop, so its clock is the round clock there
  const plantClock = (phase === "result" && !stay) || phase === "reveal" || phase === "verdict";
  const clock = clockAt(tape.t, drill.roundClock, plantClock ? drill.plant : null);

  return (
    <>
      <TableScreen drill={drill} map={map} phase={phase} t={tape.t} clock={clock} playing={tape.playing}
        speed={tape.speed} call={call} choice={choice} revealUntil={revealUntil} onCall={makeCall} onChoose={makeChoice} onRewatch={rewatch}
        onTogglePlay={togglePlay} onSpeed={tape.setSpeed} onDone={showResult} onRoll={roll} onAgain={restart}
        onSkip={skip} onNext={goNext} progress={progress} method={method} />
      <div className="sr-only" aria-live="polite">{announce}</div>
    </>
  );
}
