import { formatClock } from "./tape";
import type { Drill } from "./types";

interface Props {
  drill: Drill;
  t: number;
  limit: number;
  phase: string;
  playing: boolean;
  speed: number;
  canSeek: boolean;
  onSpeed: (s: number) => void;
  onToggle: () => void;
  onSeek: (t: number) => void;
}

const SPEEDS = [1, 2, 4];

/** The tape strip. Before the call it only knows the round up to the freeze:
 *  no kill ticks, no plant marker, nothing past the stop line. */
export function TapeStrip({ drill, t, limit, phase, playing, speed, canSeek, onSpeed, onToggle, onSeek }: Props) {
  const t0 = drill.tapeStart;
  const span = drill.end - t0;
  const at = (v: number) => `${(100 * Math.max(0, v - t0)) / span}%`;
  const known = phase === "result" || phase === "reveal" ? t : Math.min(t, drill.freezeAt);
  const showFuture = phase === "result";
  const clock = (v: number) => formatClock(Math.max(0, drill.roundClock - v));
  const toggleLabel = playing ? "Pause" : phase === "brief" ? "Roll tape" : "Play";

  return (
    <div className="tape">
      <button type="button" className="tape-toggle" onClick={onToggle} disabled={phase === "call" && !playing}
        aria-label={toggleLabel}>
        {playing ? (
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" /><rect x="9.5" y="2" width="3.5" height="12" /></svg>
        ) : (
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2 L14 8 L4 14 Z" /></svg>
        )}
      </button>

      <div className="tape-track">
        <div className="tape-rail" aria-hidden="true">
          <div className="tape-fill" style={{ width: at(t) }} />
          {!showFuture && <div className="tape-locked" style={{ left: at(limit) }} />}
          <div className="tape-stop" style={{ left: at(drill.freezeAt) }}>
            <span>{clock(drill.freezeAt)}</span>
          </div>
          {drill.kills
            .filter((k) => k.t >= t0 && (k.t <= known || showFuture))
            .map((k, i) => {
              const side = drill.players.find((p) => p.id === k.victim)?.side;
              return <i key={i} className={`tick ${side}`} style={{ left: at(k.t) }} />;
            })}
          {(showFuture || t >= drill.plant.t) && <i className="tick plant" style={{ left: at(drill.plant.t) }} />}
        </div>
        <input
          type="range"
          className="tape-scrub"
          min={t0}
          max={drill.end}
          step={0.1}
          value={t}
          disabled={!canSeek || phase === "brief"}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Round time"
          aria-valuetext={`${clock(t)} on the round clock`}
        />
      </div>

      <div className="tape-speed" role="group" aria-label="Playback speed">
        {SPEEDS.map((s) => (
          <button key={s} type="button" aria-pressed={speed === s} onClick={() => onSpeed(s)}>
            {s}×
          </button>
        ))}
      </div>
    </div>
  );
}
