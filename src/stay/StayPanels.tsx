// The panels for "Stay or leave": the start, the question, the moment after it, and the answer.
// Every count is one tick per real round, with the number beside it.

import { useFocus } from "../table/panels";
import type { Cell, StayDrill } from "../types";
import { came, GROUP_NAMES, weigh, whatHappened, whoYouAre, yourMove } from "./story";
import "./stay.css";

/** Ticks a row holds before it wraps onto another line (the panel's width at 4 px a tick). */
const ROW_COLS = 80;

export function StayStartPanel({ drill, rounds, onRoll, phone }: { drill: StayDrill; rounds: number; onRoll: () => void; phone: boolean }) {
  const go = useFocus<HTMLButtonElement>();
  return (
    <div className="tb-start">
      <p className="tb-eyebrow">You're {drill.defend.name}, defending</p>
      <h1>Nobody is near your site.</h1>
      <p className="tb-start-how">Stay and guard it, or leave and help the others?</p>
      <p className="tb-note">
        <span className="num">{rounds}</span> {rounds === 1 ? "round" : "rounds"} as {drill.defend.name}. After {rounds === 1 ? "it" : "each one"}, you see what they did.
      </p>
      <div className="tb-start-foot">
        <button ref={go} type="button" className="tb-btn is-primary" onClick={onRoll} aria-keyshortcuts="Space">
          Roll tape{!phone && <kbd>Space</kbd>}
        </button>
      </div>
    </div>
  );
}

/** The question. Stay and Leave are always in this order. */
export function StayAsk({ drill, down, onChoose, onRewatch, phone }: {
  drill: StayDrill; down: boolean | null; onChoose: (stay: boolean) => void; onRewatch: () => void; phone: boolean;
}) {
  return (
    <>
      <div className="st-ask">
        <p className="tb-eyebrow">{whoYouAre(drill)}</p>
        <button type="button" className="tb-rewatch" onClick={onRewatch} aria-keyshortcuts="R">
          Rewatch{!phone && <kbd>R</kbd>}
        </button>
        <h1>Nobody's here. Stay or leave?</h1>
      </div>
      <div className="tb-keys st-keys" role="group" aria-label="Stay or leave">
        {([[true, "Stay", "S"], [false, "Leave", "L"]] as const).map(([stay, word, key]) => (
          <button key={key} type="button" className={`tb-key${down === stay ? " is-down" : ""}`}
            onClick={() => onChoose(stay)} aria-keyshortcuts={key}>
            <span className="st-cap">{word}</span>
            {!phone && <kbd>{key}</kbd>}
          </button>
        ))}
      </div>
    </>
  );
}

/** While the real round plays on, and at the plant: did they come? */
export function StayLand({ drill, stay, answered, note }: { drill: StayDrill; stay: boolean; answered: boolean; note: React.ReactNode }) {
  return (
    <div className="tb-land">
      <p className="tb-eyebrow">{yourMove(stay, drill.stay.site)}</p>
      {answered
        ? <p className={`tb-verdict ${came(drill) ? "is-came" : "is-none"}`}>{came(drill) ? "They came." : "Nobody came."}</p>
        : <p className="tb-verdict is-pending">The round plays on</p>}
      <p className="tb-note">{note}</p>
    </div>
  );
}

function TickRow({ name, v, now, hot }: { name: string; v: Cell; now?: boolean; hot?: boolean }) {
  const rows = Math.max(2, Math.ceil(v[1] / ROW_COLS));
  return (
    <li className={now ? "is-now" : undefined}>
      <span className="st-row-name">{name}{now && <em>this round</em>}</span>
      <b className="num">{v[0]} of {v[1]}</b>
      <i className={`nw-row${hot ? " is-hot" : ""}${rows > 2 ? " is-dense" : ""}`} style={{ gridTemplateRows: `repeat(${rows}, var(--row-h))` }} aria-hidden="true">
        {Array.from({ length: v[1] }, (_, i) => <b key={i} className={i < v[0] ? "is-hit" : ""} />)}
      </i>
    </li>
  );
}

/** The answer: what happened, how often they came here before, one sentence, and what the pros did. */
export function StayResultPanel({ drill, stay, onAgain, onNext, last, phone }: {
  drill: StayDrill; stay: boolean; onAgain: () => void; onNext: () => void; last: boolean; phone: boolean;
}) {
  const next = useFocus<HTMLButtonElement>();
  const s = drill.stay;
  const hit = came(drill);
  return (
    <div className="tb-result st-result">
      <div className="st-result-body">
        <p className="tb-eyebrow">{yourMove(stay, s.site)}</p>
        <p className={`tb-verdict ${hit ? "is-came" : "is-none"}`}>{hit ? "They came." : "Nobody came."}</p>
        <p className="tb-judge">{whatHappened(drill)}</p>

        <section className="tb-clue" aria-label="How often they came">
          <h2>Quiet {s.site} on {drill.mapName}: how often they came</h2>
          <ul className="st-rows">
            {s.byMid.map((v, i) => <TickRow key={i} name={GROUP_NAMES[i]} v={v} now={s.group === i} hot />)}
          </ul>
          <p className="st-say">{weigh(stay, drill)}</p>
        </section>

        <section className="tb-clue" aria-label="What the pros did">
          <h2>What the nearest defender did</h2>
          <ul className="st-rows">
            <TickRow name={`Stayed, ${GROUP_NAMES[s.group].toLowerCase()}`} v={s.prosByMid[s.group]} />
          </ul>
          <p className="tb-note st-foot">Earlier matches only. The first count needs a plant, so it has fewer rounds than the second.</p>
        </section>
      </div>

      <div className="tb-result-foot st-go">
        <button type="button" className="tb-btn" onClick={onAgain} aria-keyshortcuts="R">Again{!phone && <kbd>R</kbd>}</button>
        <button ref={next} type="button" className="tb-btn is-primary" onClick={onNext} aria-keyshortcuts="Space">
          {last ? "End of the match" : "Next round"}{!phone && <kbd>Space</kbd>}
        </button>
      </div>
    </div>
  );
}
