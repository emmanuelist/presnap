import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapView } from "./MapView";
import { Evidence } from "./Evidence";
import { SplitBar } from "./SplitBar";
import { TapeStrip } from "./TapeStrip";
import { TableScreen } from "./table/TableScreen";
import { revealSpeed } from "./table/reveal";
import { clockAt, favourite, formatClock, pct, total } from "./tape";
import { useTape } from "./useTape";
import type { Drill, MapData, Site } from "./types";

// brief -> rolling -> call -> reveal (the real round plays on) -> verdict (on the
// table, at the plant) -> rewind (back to the freeze) -> landing (the similar
// rounds land) -> result
type Phase = "brief" | "rolling" | "call" | "reveal" | "verdict" | "rewind" | "landing" | "result";
const AFTER_PLANT = 0.4; // the planter's dot settles on the spot
const VERDICT_MS = 2000;
const REWIND_MS = 1000;

type Loaded = { drill: Drill; map: MapData } | { error: string } | null;

async function load(): Promise<{ drill: Drill; map: MapData }> {
  const get = async <T,>(path: string): Promise<T> => {
    const r = await fetch(path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json() as Promise<T>;
  };
  // The pipeline's drill order is the play order; the first one opens unless
  // the link names a drill (?drill=g2-ascent-r12).
  const index = await get<{ drills: { id: string }[] }>("/derived/index.json");
  const asked = new URLSearchParams(window.location.search).get("drill");
  const id = index.drills.find((d) => d.id === asked)?.id ?? index.drills[0].id;
  const drill = await get<Drill>(`/derived/drill-${id}.json`);
  const map = await get<MapData>(`/derived/map-${drill.map}.json`);
  return { drill, map };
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
  return <DrillScreen drill={data.drill} map={data.map} />;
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

function DrillScreen({ drill, map }: { drill: Drill; map: MapData }) {
  const [phase, setPhase] = useState<Phase>("brief");
  const [call, setCall] = useState<Site | null>(null);
  const [ghosts, setGhosts] = useState(false);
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
    setGhosts(false);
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
    setPhase("result");
  }, [seek, revealUntil]);

  const restart = useCallback(() => {
    tape.pause();
    tape.seek(start);
    tape.setSpeed(2);
    setCall(null);
    setGhosts(false);
    setPhase("brief");
    setAnnounce("Drill reset.");
  }, [tape, start]);

  // Look-alikes are positions at the freeze, so compare them at the freeze.
  const showGhosts = useCallback(
    (on: boolean) => {
      setGhosts(on);
      if (on) {
        tape.pause();
        tape.seek(drill.freezeAt);
      }
    },
    [tape, drill.freezeAt],
  );

  const togglePlay = useCallback(() => {
    if (tape.playing) return tape.pause();
    if (phase === "brief") return roll();
    if (phase !== "result" && phase !== "rolling") return;
    if (phase === "result") return tape.play(drill.end, tape.t >= drill.end ? start : undefined);
    tape.play(limit);
  }, [tape, phase, roll, limit, drill, start]);

  // keyboard: Space play/pause, R rewatch, G ghosts (A/B and the reveal's keys live on the table)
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
      } else if (k === "g" && phase === "result") {
        showGhosts(!ghosts);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, togglePlay, rewatch, showGhosts, ghosts]);

  const clock = clockAt(tape.t, drill.roundClock, phase === "result" || phase === "reveal" || phase === "verdict" ? drill.plant : null);
  const freezeClock = formatClock(drill.roundClock - drill.freezeAt);
  const s = drill.source;
  const mapLabel = useMemo(() => {
    const look = drill.lookAtFreeze.map((p) => `${p.name} in ${p.where}`).join(", ");
    return `Top-down map of ${drill.mapName}. ${drill.attack.name} attacking. At ${freezeClock}: ${look}.`;
  }, [drill, freezeClock]);

  if (phase !== "brief" && phase !== "result")
    return (
      <>
        <TableScreen drill={drill} map={map} phase={phase} t={tape.t} clock={clock} playing={tape.playing}
          speed={tape.speed} call={call} revealUntil={revealUntil} onCall={makeCall} onRewatch={rewatch}
          onTogglePlay={togglePlay} onSpeed={tape.setSpeed} onDone={showResult} />
        <div className="sr-only" aria-live="polite">{announce}</div>
      </>
    );

  return (
    <div className="app" data-phase={phase}>
      <header className="top">
        <span className="wordmark">Presnap</span>
        <span className="crumb">
          Drill 01 <span aria-hidden="true">·</span> {drill.attack.name} attack <span aria-hidden="true">·</span>{" "}
          {drill.mapName}
        </span>
      </header>

      <main id="main" className="stage">
        <section className="board" aria-label="Round tape">
          <div className="board-head">
            <div className={`clock ${clock.kind}`}
              aria-label={clock.kind === "spike" ? "Spike timer" : "Round clock"}>
              <span className="clock-kind">{clock.kind === "spike" ? "Spike" : "Round"}</span>
              <span className="clock-time">{formatClock(clock.seconds)}</span>
            </div>
            <ul className="legend" aria-label="Legend">
              <li className="attack">{drill.attack.name}</li>
              <li className="defend">{drill.defend.name}</li>
            </ul>
          </div>
          <div className="map-wrap">
            <MapView
              map={map}
              drill={drill}
              t={tape.t}
              frozen={false}
              revealSite={phase === "result"}
              ghosts={ghosts}
              label={mapLabel}
              trail={phase === "result" ? 12 : Infinity}
            />
          </div>
          <TapeStrip
            drill={drill}
            t={tape.t}
            limit={limit}
            phase={phase}
            playing={tape.playing}
            speed={tape.speed}
            onSpeed={tape.setSpeed}
            onToggle={togglePlay}
            onSeek={(v) => {
              tape.pause();
              tape.seek(Math.max(start, Math.min(v, limit)));
            }}
            canSeek
          />
        </section>

        <aside className="panel" aria-label="Drill">
          <div className="source">
            <p className="eyebrow">Real round</p>
            <p className="match">
              {drill.attack.name} <span className="v">v</span> {drill.defend.name}
            </p>
            <p className="meta">
              {s.event} · {s.stage}
              <br />
              {new Date(s.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
              {s.game ? ` · Map ${s.game}` : ""} · Round {s.round}
            </p>
            <dl className="facts">
              <div>
                <dt>Score</dt>
                <dd className="num">
                  {s.score.attack}–{s.score.defend}
                </dd>
              </div>
              <div>
                <dt>Loadout</dt>
                <dd className="num">
                  {s.loadout.attack.toLocaleString("en-US")} <span className="muted">v</span>{" "}
                  {s.loadout.defend.toLocaleString("en-US")}
                </dd>
              </div>
            </dl>
          </div>

          {phase === "brief" && <Brief drill={drill} freezeClock={freezeClock} onRoll={roll} />}

          {phase === "result" && call && (
            <Evidence drill={drill} call={call} ghosts={ghosts} onGhosts={showGhosts} onRestart={restart}
              freezeClock={freezeClock} />
          )}
        </aside>
      </main>

      <div className="sr-only" aria-live="polite">{announce}</div>
    </div>
  );
}

function Brief({ drill, freezeClock, onRoll }: { drill: Drill; freezeClock: string; onRoll: () => void }) {
  const b = drill.evidence.baseRate;
  const fav = favourite(b.counts);
  const n = total(b.counts);
  return (
    <div className="step">
      <p className="eyebrow">You're {drill.defend.name}, defending</p>
      <h1 className="ask">Read {drill.attack.name.split(" ")[0]}'s attack before they commit.</h1>
      <p className="hint">
        The tape runs from <b className="num">{formatClock(drill.roundClock - drill.tapeStart)}</b> and stops at{" "}
        <b className="num">{freezeClock}</b>, before they commit. Then you call the site they plant.
      </p>
      <div className="file">
        <p className="file-head">
          Scouting file <span className="muted">· {n} {drill.mapName} plants, {b.series} other matches</span>
        </p>
        <SplitBar counts={b.counts} />
        <p className="file-note">
          Their favourite is {fav}. Always guessing {fav} is right {pct(b.counts[fav] ?? 0, n)} of the time. A good read beats that.
        </p>
      </div>
      <button type="button" className="primary" onClick={onRoll} autoFocus>
        Roll tape <kbd aria-hidden="true">Space</kbd>
      </button>
    </div>
  );
}
