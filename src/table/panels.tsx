// The panels that sit on the table before the tape and after the reveal. Every
// count is one tick per real round, with the number beside it.

import { formatClock, total } from "../tape";
import type { Counts, Drill, Site } from "../types";
import type { Read } from "./reveal";

/** The pipeline's score for the method on every testable round (index.json). */
export interface Method {
  testable: Score;
  sure: Score & { agree: number };
  unsure: Score;
  drills: Score;
}
interface Score { right: number; of: number; matches: number }

/** Thin ticks, one per round, grouped by site in map order. */
export function SplitTicks({ counts, order, label }: { counts: Counts; order: Site[]; label: string }) {
  return (
    <div className="tb-split" role="img" aria-label={`${label}: ${order.map((s) => `${s} ${counts[s] ?? 0}`).join(", ")}`}>
      {order.map((s) => (
        <span key={s} className="tb-split-site">
          <b>{s}</b>
          <span className="tb-split-ticks" aria-hidden="true">
            {Array.from({ length: counts[s] ?? 0 }, (_, i) => <i key={i} />)}
          </span>
          <span className="num">{counts[s] ?? 0}</span>
        </span>
      ))}
    </div>
  );
}

/** How a split reads in words: even, or leaning one way with its count. */
export function splitWords(c: Counts, order: Site[]): string {
  const n = total(c);
  const [hi, lo] = [...order].sort((a, b) => (c[b] ?? 0) - (c[a] ?? 0));
  const gap = (c[hi] ?? 0) - (c[lo] ?? 0);
  return gap <= Math.max(2, n * 0.15) ? "an even split" : `${hi} in ${c[hi]} of ${n}`;
}

export function StartPanel({ drill, order, onRoll, phone }: { drill: Drill; order: Site[]; onRoll: () => void; phone: boolean }) {
  const b = drill.evidence.baseRate;
  const team = drill.attack.name.split(" ")[0];
  return (
    <div className="tb-start">
      <p className="tb-eyebrow">You're {drill.defend.name}, defending</p>
      <h1>Read {team} before they commit.</h1>
      <div className="tb-start-file">
        <SplitTicks counts={b.counts} order={order} label={`${team}'s ${drill.mapName} plants in earlier matches`} />
        <p className="tb-note">
          <span className="num">{total(b.counts)}</span> plants in <span className="num">{b.series}</span> earlier matches: {splitWords(b.counts, order)}
        </p>
      </div>
      <div className="tb-start-foot">
        <span className="tb-note">Stops at <span className="num">{formatClock(drill.roundClock - drill.freezeAt)}</span></span>
        <button type="button" className="tb-btn is-primary" onClick={onRoll} aria-keyshortcuts="Space" autoFocus>
          Roll tape{!phone && <kbd>Space</kbd>}
        </button>
      </div>
    </div>
  );
}

export function ResultPanel({ drill, call, read, method, order, onAgain, onPlayOn, playing, phone }: {
  drill: Drill; call: Site; read: Read; method: Method | null; order: Site[];
  onAgain: () => void; onPlayOn: () => void; playing: boolean; phone: boolean;
}) {
  const ev = drill.evidence;
  const team = drill.attack.name.split(" ")[0];
  const at = formatClock(drill.roundClock - drill.freezeAt);
  const looks = ev.lookalikes;

  // say when the similar rounds lean on one match, and when it was the match just before
  const byMatch = Object.entries(drill.selection.byMatch).sort((a, b) => b[1] - a[1]);
  const [topSeries, topN] = byMatch[0] ?? ["", 0];
  const topOpp = looks.find((l) => l.series === topSeries)?.opponent;
  const previous = ev.earlier[ev.earlier.length - 1] === topSeries;
  const leans = topN >= 4 && topOpp;

  const rule = ev.rule;
  const ruleCounts = rule.applies ? rule.yes : rule.no;
  const tellN = ev.tell ? total(ev.tell.counts) : 0;

  return (
    <div className="tb-result">
      <p className="tb-eyebrow">You called <b>{call}</b></p>
      <p className={`tb-verdict ${read.right ? "is-right" : "is-wrong"}`}>{read.headline}</p>
      <p className="tb-judge">{read.judgement}</p>

      <section className="tb-clue is-lead" aria-label="The strongest clue">
        <p className="tb-eyebrow">What gave it away</p>
        <h2>Rounds like this went <b>{read.majority}</b> in <span className="num">{read.agree} of {read.of}</span></h2>
        <ol className="tb-ticks" aria-label={`${read.of} similar rounds`}>
          {looks.map((l) => (
            <li key={`${l.series}-${l.round}`} className={`is-in${l.site !== read.majority ? " is-odd" : ""}`}
              title={`v ${l.opponent}, ${l.date}, round ${l.round}: ${l.site}`}>{l.site}</li>
          ))}
        </ol>
        <p className="tb-note">
          The {read.of} closest {team} setups at <span className="num">{at}</span>, from <span className="num">{read.matches}</span> earlier matches.
          {leans && <> <span className="num">{topN}</span> of them are from {previous ? "their previous match" : "one match"}, v {topOpp}{previous ? `: ${team} had just done this.` : "."}</>}
        </p>
      </section>

      <section className="tb-clue" aria-label="Other clues">
        <h3>{rule.applies ? "Nobody" : "Someone"} on the A side at <span className="num">{at}</span></h3>
        <SplitTicks counts={ruleCounts} order={order} label="Earlier rounds like that" />
        {!rule.applies && <p className="tb-note">A weak clue on its own: they still went B in <span className="num">{ruleCounts.B ?? 0}</span> of <span className="num">{total(ruleCounts)}</span>.</p>}
        {ev.tell && tellN > 0 && (
          <>
            <h3>{ev.tell.player} in {ev.tell.where}</h3>
            <SplitTicks counts={ev.tell.counts} order={order} label={`Earlier rounds with ${ev.tell.player} there`} />
            {tellN < 5 && <p className="tb-note">Only <span className="num">{tellN}</span> rounds: a hint, not a habit.</p>}
          </>
        )}
        <h3>Every earlier {drill.mapName} plant</h3>
        <SplitTicks counts={ev.baseRate.counts} order={order} label={`${team}'s earlier ${drill.mapName} plants`} />
      </section>

      {method && read.agree >= method.sure.agree && (
        <p className="tb-method">
          When <span className="num">{method.sure.agree}</span> or more of the <span className="num">7</span> agreed, they named the site in{" "}
          <span className="num">{method.sure.right} of {method.sure.of}</span> {team} attack rounds. This round was picked by a rule that never looks at the result; the match was picked by hand.
        </p>
      )}

      <div className="tb-result-foot">
        <button type="button" className="tb-btn" onClick={onAgain} aria-keyshortcuts="R">Again{!phone && <kbd>R</kbd>}</button>
        <button type="button" className="tb-btn is-primary" onClick={onPlayOn} aria-keyshortcuts="Space" autoFocus>
          {playing ? "Pause" : "Play on"}{!phone && <kbd>Space</kbd>}
        </button>
      </div>
    </div>
  );
}
