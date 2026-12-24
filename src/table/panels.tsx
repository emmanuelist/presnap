// The panels that sit on the table before the tape and after the reveal. Every
// count is one tick per real round, with the number beside it.

import { useEffect, useRef } from "react";
import type { RoundRecord } from "../session";
import { possessive, shortTeam } from "../teams";
import { formatClock, total } from "../tape";
import type { Counts, Drill, Site } from "../types";
import type { Read } from "./reveal";
import type { Progress } from "./TableScreen";

/** Focus a control when `when` turns true, without scrolling the page (autoFocus scrolls the phone's page). */
export function useFocus<T extends HTMLElement>(when = true) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (when) ref.current?.focus({ preventScroll: true });
  }, [when]);
  return ref;
}

/** The pipeline's score for the method on every testable round (index.json). */
export interface Method {
  testable: Score;
  sure: Score & { agree: number };
  unsure: Score;
  drills: Score;
}
interface Score {
  right: number; of: number; matches: number;
  /** always guessing the site with the most earlier plants; a tie of k sites scores 1/k */
  favourite: number; ties: number;
}

/** Thin ticks, one per round, grouped by site in map order. */
/** Past this many rounds a tick each no longer fits a panel: the rows become bars to scale. */
const TICKS_MAX = 60;

export function SplitTicks({ counts, order, label }: { counts: Counts; order: Site[]; label: string }) {
  const n = total(counts);
  const most = Math.max(1, ...order.map((s) => counts[s] ?? 0));
  const bars = n > TICKS_MAX;
  return (
    <div className={`tb-split${bars ? " is-bars" : ""}`} role="img" aria-label={`${label}: ${order.map((s) => `${s} ${counts[s] ?? 0}`).join(", ")}`}>
      {order.map((s) => (
        <span key={s} className="tb-split-site">
          <b>{s}</b>
          {bars
            ? <span className="tb-split-bar" aria-hidden="true"><i style={{ width: `${(100 * (counts[s] ?? 0)) / most}%` }} /></span>
            : <span className="tb-split-ticks" aria-hidden="true">{Array.from({ length: counts[s] ?? 0 }, (_, i) => <i key={i} />)}</span>}
          <span className="num">{counts[s] ?? 0}</span>
        </span>
      ))}
    </div>
  );
}

/** How a split reads in words: even, or leaning one way with its count. */
export function splitWords(c: Counts, order: Site[]): string {
  const n = total(c);
  const by = [...order].sort((a, b) => (c[b] ?? 0) - (c[a] ?? 0));
  const [hi, lo] = [by[0], by[by.length - 1]];
  const gap = (c[hi] ?? 0) - (c[lo] ?? 0);
  return gap <= Math.max(2, n * 0.15) ? "an even split" : `${hi} in ${c[hi]} of ${n}`;
}

export function StartPanel({ drill, order, onRoll, phone }: { drill: Drill; order: Site[]; onRoll: () => void; phone: boolean }) {
  const b = drill.evidence.baseRate;
  const go = useFocus<HTMLButtonElement>();
  const team = shortTeam(drill.attack.name);
  return (
    <div className="tb-start">
      <p className="tb-eyebrow">You're {drill.defend.name}, defending</p>
      <h1>Read {team} before they commit.</h1>
      <div className="tb-start-file">
        <SplitTicks counts={b.counts} order={order} label={`Every team's ${drill.mapName} plants in earlier matches`} />
        <p className="tb-note">
          <span className="num">{total(b.counts)}</span> plants in <span className="num">{b.series}</span> earlier matches: {splitWords(b.counts, order)}
        </p>
      </div>
      <div className="tb-start-foot">
        <span className="tb-note">Stops at <span className="num">{formatClock(drill.roundClock - drill.freezeAt)}</span></span>
        <button ref={go} type="button" className="tb-btn is-primary" onClick={onRoll} aria-keyshortcuts="Space">
          Roll tape{!phone && <kbd>Space</kbd>}
        </button>
      </div>
    </div>
  );
}

/** Every round after a session's first opens on its first moment with its score, then rolls by itself. */
export function NextPanel({ drill, onRoll, phone }: { drill: Drill; onRoll: () => void; phone: boolean }) {
  const s = drill.source;
  return (
    <div className="tb-start">
      <p className="tb-eyebrow">Next round</p>
      <h1>Round <span className="num">{s.round}</span>, {shortTeam(drill.attack.name)} <span className="num">{s.score.attack}–{s.score.defend}</span> {drill.defend.name}</h1>
      <p className="tb-note">The tape rolls in a moment.</p>
      <div className="tb-start-foot">
        <span className="tb-note">Stops at <span className="num">{formatClock(drill.roundClock - drill.freezeAt)}</span></span>
        <button type="button" className="tb-btn" onClick={onRoll} aria-keyshortcuts="Space">Roll now{!phone && <kbd>Space</kbd>}</button>
      </div>
    </div>
  );
}

/** After a session's last round. A plain list for now; the real end screen comes next. */
export function EndPanel({ progress }: { progress: Progress }) {
  const right = progress.records.filter((r) => r.right).length;
  return (
    <div className="tb-result">
      <p className="tb-eyebrow">Session over</p>
      <h2 className="tb-end-head">You read <span className="num">{right}</span> of <span className="num">{progress.records.length}</span></h2>
      <table className="tb-end">
        <thead><tr><th>Round</th><th>Score</th><th>You</th><th>They</th><th>Time</th></tr></thead>
        <tbody>
          {progress.records.map((r: RoundRecord) => {
            const l = progress.labels[r.drill];
            return (
              <tr key={r.drill} className={r.right ? "is-right" : "is-wrong"}>
                <td className="num">{l?.round}</td>
                <td className="num">{l?.score}</td>
                <td>{r.call}</td>
                <td>{r.planted}</td>
                <td className="num">{(r.ms / 1000).toFixed(1)} s</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ResultPanel({ drill, call, read, method, order, onAgain, onPlayOn, onNext, last, playing, phone }: {
  drill: Drill; call: Site; read: Read; method: Method | null; order: Site[];
  onAgain: () => void; onPlayOn: () => void; onNext: () => void; last: boolean; playing: boolean; phone: boolean;
}) {
  const next = useFocus<HTMLButtonElement>();
  const ev = drill.evidence;
  const team = shortTeam(drill.attack.name);
  const at = formatClock(drill.roundClock - drill.freezeAt);
  const looks = ev.lookalikes;
  const own = drill.selection.own;

  // say when the similar rounds lean on one match
  const byMatch = Object.entries(drill.selection.byMatch).sort((a, b) => b[1] - a[1]);
  const [topSeries, topN] = byMatch[0] ?? ["", 0];
  const top = looks.find((l) => l.series === topSeries);
  const leans = topN >= 4 && top;

  const rule = ev.rule;
  const ruleCounts = rule ? (rule.applies ? rule.yes : rule.no) : null;
  const tellN = ev.tell ? total(ev.tell.counts) : 0;

  return (
    <div className="tb-result">
      <p className="tb-eyebrow">You called <b>{call}</b></p>
      <p className={`tb-verdict ${read.right ? "is-right" : "is-wrong"}`}>{read.headline}</p>
      <p className="tb-judge">{read.judgement}</p>

      <section className="tb-clue is-lead" aria-label="The strongest clue">
        {/* when the footage pointed the wrong way, it didn't give anything away */}
        <p className="tb-eyebrow">{read.majority === drill.plant.site ? "What gave it away" : "What the footage said"}</p>
        <h2>Rounds like this went <b>{read.majority}</b> in <span className="num">{read.agree} of {read.of}</span></h2>
        <ol className="tb-ticks" aria-label={`${read.of} similar rounds`}>
          {looks.map((l) => (
            <li key={`${l.series}-${l.round}`} className={`is-in${l.site !== read.majority ? " is-odd" : ""}`}
              title={`${shortTeam(l.attack)} v ${shortTeam(l.opponent)}, ${l.date}, round ${l.round}: ${l.site}`}>{l.site}</li>
          ))}
        </ol>
        <p className="tb-note">
          The {read.of} closest setups at <span className="num">{at}</span> by any team, from <span className="num">{read.matches}</span> earlier matches;{" "}
          {own === 0 ? <>none of them {possessive(team)}.</> : <><span className="num">{own}</span> of them {possessive(team)}.</>}
          {leans && <> <span className="num">{topN}</span> come from one match, {shortTeam(top.attack)} v {shortTeam(top.opponent)}.</>}
        </p>
      </section>

      <section className="tb-clue" aria-label="Other clues">
        {rule && ruleCounts && (
          <>
            <h3>{rule.applies ? "Nobody" : "Someone"} on the A side at <span className="num">{at}</span></h3>
            <SplitTicks counts={ruleCounts} order={order} label="Earlier rounds like that" />
            {!rule.applies && <p className="tb-note">A weak clue on its own: they still went B in <span className="num">{ruleCounts.B ?? 0}</span> of <span className="num">{total(ruleCounts)}</span>.</p>}
          </>
        )}
        {ev.tell && tellN > 0 && (
          <>
            <h3>{ev.tell.player} in {ev.tell.where}</h3>
            <SplitTicks counts={ev.tell.counts} order={order} label={`Earlier rounds with ${ev.tell.player} there`} />
            {tellN < 5 && <p className="tb-note">Only <span className="num">{tellN}</span> rounds: a hint, not a habit.</p>}
          </>
        )}
        <h3>Every earlier {drill.mapName} plant</h3>
        <SplitTicks counts={ev.baseRate.counts} order={order} label={`Every team's earlier ${drill.mapName} plants`} />
      </section>

      {method && read.agree >= method.sure.agree && (
        <p className="tb-method">
          When <span className="num">{method.sure.agree}</span> or more of the <span className="num">7</span> agreed, they named the site in{" "}
          <span className="num">{method.sure.right} of {method.sure.of}</span> {team} attack rounds. Always guessing the site they had planted more:{" "}
          <span className="num">{fmtHalf(method.sure.favourite)}</span>. This round was picked by a rule that never looks at the result.
        </p>
      )}

      <div className="tb-result-foot">
        <button type="button" className="tb-text" onClick={onPlayOn}>{playing ? "Pause" : "Play on"}</button>
        <button type="button" className="tb-btn" onClick={onAgain} aria-keyshortcuts="R">Again{!phone && <kbd>R</kbd>}</button>
        <button ref={next} type="button" className="tb-btn is-primary" onClick={onNext} aria-keyshortcuts="Space">
          {last ? "End of session" : "Next round"}{!phone && <kbd>Space</kbd>}
        </button>
      </div>
    </div>
  );
}

/** 41 -> "41", 115.5 -> "115.5": a tie split evenly can leave a half. */
const fmtHalf = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
