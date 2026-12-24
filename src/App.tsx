import { useCallback, useEffect, useRef, useState } from "react";
import type { Method } from "./table/panels";
import { TableScreen } from "./table/TableScreen";
import { revealSpeed } from "./table/reveal";
import { clockAt, formatClock } from "./tape";
import { useTape } from "./useTape";
import type { Drill, MapData, Site } from "./types";

// brief -> rolling -> call -> reveal (the real round plays on) -> verdict (on the
// table, at the plant) -> rewind (back to the freeze) -> landing (the similar
// rounds land) -> result
type Phase = "brief" | "rolling" | "call" | "reveal" | "verdict" | "rewind" | "landing" | "result";
const AFTER_PLANT = 0.4; // the planter's dot settles on the spot
const VERDICT_MS = 2000;
const REWIND_MS = 1000;

type Data = { drill: Drill; map: MapData; method: Method | null };
type Loaded = Data | { error: string } | null;

async function load(): Promise<Data> {
  const get = async <T,>(path: string): Promise<T> => {
    const r = await fetch(path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json() as Promise<T>;
  };
  // The pipeline's drill order is the play order; the first one opens unless
  // the link names a drill (?drill=g2-ascent-r12).
  const index = await get<{ drills: { id: string }[]; method?: Method }>("/derived/index.json");
  const asked = new URLSearchParams(window.location.search).get("drill");
  const id = index.drills.find((d) => d.id === asked)?.id ?? index.drills[0].id;
  const drill = await get<Drill>(`/derived/drill-${id}.json`);
  const map = await get<MapData>(`/derived/map-${drill.map}.json`);
  return { drill, map, method: index.method ?? null };
}

export function App() {
  const [data, setData] = useState<Loaded>(null);
  useEffect(() => {
    load().then(setData, (e: Error) => setData({ error: e.message }));
  }, []);

  if (!data) return <Shell><p className="state">Loading the tape…</p></Shell>;
  if ("error" in data)
    return (
      <Shell>
        <div className="state state-error" role="alert">
          <h1>No drill data found</h1>
          <p>
            Drills are built from the GRID data on this machine and never ship with the repo. Run{" "}
            <code>npm run data</code>, then reload.
          </p>
          <p className="muted">{data.error}</p>
        </div>
      </Shell>
    );
  return <DrillScreen drill={data.drill} map={data.map} method={data.method} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app">
      <header className="top">
        <span className="wordmark">Presnap</span>
      </header>
      <main id="main">{children}</main>
    </div>
  );
}

function DrillScreen({ drill, map, method }: { drill: Drill; map: MapData; method: Method | null }) {
  const [phase, setPhase] = useState<Phase>("brief");
  const [call, setCall] = useState<Site | null>(null);
  const [announce, setAnnounce] = useState("");

  const revealUntil = Math.min(drill.end, drill.plant.t + AFTER_PLANT);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const onStop = useCallback(
    (t: number) => {
      const p = phaseRef.current;
      if (p === "rolling" && t >= drill.freezeAt) {
        setPhase("call");
        setAnnounce(`Tape stopped at ${formatClock(drill.roundClock - drill.freezeAt)}. Call the site: A or B.`);
      } else if (p === "result") {
        setAnnounce("End of the round.");
      } else if (p === "reveal") {
        setPhase("verdict");
        setAnnounce(`${drill.attack.name} planted ${drill.plant.site}.`);
      }
    },
    [drill],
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
  }, [drill.freezeAt, tape]);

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
      tape.setSpeed(speedOn);
      tape.play(revealUntil, drill.freezeAt);
    },
    [drill.freezeAt, revealUntil, tape, speedOn],
  );

  // The verdict holds, then the tape runs back to the freeze for the similar rounds.
  const { seek } = tape;
  useEffect(() => {
    if (phase === "verdict") {
      const id = setTimeout(() => setPhase("rewind"), VERDICT_MS);
      return () => clearTimeout(id);
    }
    if (phase !== "rewind") return;
    const land = () => {
      seek(drill.freezeAt);
      setPhase("landing");
      setAnnounce("Back at the freeze. The rounds that looked like this one land on the map.");
    };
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
  }, [phase, drill.freezeAt, revealUntil, seek]);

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
    setPhase("brief");
    setAnnounce("Drill reset.");
  }, [tape, start]);

  const togglePlay = useCallback(() => {
    if (tape.playing) return tape.pause();
    if (phase === "brief") return roll();
    if (phase !== "result" && phase !== "rolling") return;
    if (phase === "result") return tape.play(drill.end, tape.t >= drill.end ? revealUntil : undefined);
    tape.play(limit);
  }, [tape, phase, roll, limit, drill, revealUntil]);

  // keyboard: Space play/pause, R rewatch or again (A/B and the reveal's keys live on the table)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      const k = e.key.toLowerCase();
      if (k === " " && !el.closest("button, summary")) {
        e.preventDefault();
        togglePlay();
      } else if (k === "r" && (phase === "call" || phase === "rolling")) {
        rewatch();
      } else if (k === "r" && phase === "result") {
        restart();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, togglePlay, rewatch, restart]);

  const clock = clockAt(tape.t, drill.roundClock, phase === "result" || phase === "reveal" || phase === "verdict" ? drill.plant : null);

  return (
    <>
      <TableScreen drill={drill} map={map} phase={phase} t={tape.t} clock={clock} playing={tape.playing}
        speed={tape.speed} call={call} revealUntil={revealUntil} onCall={makeCall} onRewatch={rewatch}
        onTogglePlay={togglePlay} onSpeed={tape.setSpeed} onDone={showResult} onRoll={roll} onAgain={restart}
        method={method} />
      <div className="sr-only" aria-live="polite">{announce}</div>
    </>
  );
}
