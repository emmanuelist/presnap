import { SplitBar } from "./SplitBar";
import { favourite, formatClock, pct, total } from "./tape";
import type { Drill, Site } from "./types";

interface Props {
  drill: Drill;
  call: Site;
  freezeClock: string;
  ghosts: boolean;
  onGhosts: (v: boolean) => void;
  onRestart: () => void;
}

const HOW: Record<Drill["outcome"]["how"], string> = {
  detonated: "spike detonated",
  defused: "spike defused",
  elimination: "by elimination",
  time: "on time",
};

export function Evidence({ drill, call, freezeClock, ghosts, onGhosts, onRestart }: Props) {
  const site = drill.plant.site;
  const right = call === site;
  const ev = drill.evidence;
  const planter = drill.players.find((p) => p.id === drill.plant.player)?.name ?? "—";
  const plantClock = formatClock(drill.roundClock - drill.plant.t);
  const winner = drill.outcome.attackersWon ? drill.attack.name : drill.defend.name;
  const team = drill.attack.name.split(" ")[0];
  const fav = favourite(ev.baseRate.counts);
  const baseN = total(ev.baseRate.counts);

  const ruleYes = total(ev.rule.yes);
  const ruleNo = total(ev.rule.no);
  const ruleCounts = ev.rule.applies ? ev.rule.yes : ev.rule.no;
  const ruleSite: Site = ev.rule.applies ? "B" : "A";
  const ruleN = ev.rule.applies ? ruleYes : ruleNo;
  // Small samples are said out loud, with how much one match carries.
  const byMatch = new Map<string, { n: number; opponent: string }>();
  for (const m of ev.rule.matches) {
    const e = byMatch.get(m.series) ?? { n: 0, opponent: m.opponent };
    e.n++;
    byMatch.set(m.series, e);
  }
  const top = [...byMatch.values()].sort((a, b) => b.n - a.n)[0];
  const small = ruleN < 15 && top;
  const look = ev.lookalikes;
  const lookHits = look.filter((r) => r.site === site).length;
  const tellN = ev.tell ? total(ev.tell.counts) : 0;
  const name = (id: string) => drill.players.find((p) => p.id === id);

  return (
    <div className="step result">
      <p className={`verdict ${right ? "is-right" : "is-wrong"}`}>
        <span className="verdict-site">{site}</span>
        <span className="verdict-text">
          {right ? "Good read." : `You called ${call}.`}
          <small>
            {planter} planted {site} with {plantClock} left. {winner} won the round, {HOW[drill.outcome.how]}.
          </small>
        </span>
      </p>
      {!right && call === fav && (
        <p className="note">
          {call} is {team}'s favourite ({ev.baseRate.counts[fav]} of {baseN}). Here the setup said otherwise.
        </p>
      )}

      <h2 className="sub">What gave it away at {freezeClock}</h2>
      <p className="sub-note">Counted on {ev.rule.series} other matches. This one is left out.</p>

      <ol className="signals">
        <li className="signal">
          {/* the coachable habit: is anyone on the A side at the freeze? */}
          <h3>{ev.rule.applies ? "Nobody on the A side" : "Someone already on the A side"}</h3>
          <p>
            {ev.rule.applies ? "With no one" : "With anyone"} A-side at {freezeClock}, {team} planted{" "}
            <b>
              {ruleSite} in {ruleCounts[ruleSite] ?? 0} of {ruleN}
            </b>{" "}
            <span className="muted">({pct(ruleCounts[ruleSite] ?? 0, ruleN)})</span>.
          </p>
          <SplitBar counts={ruleCounts} mark={site} />
          {small && (
            <p className="caveat">
              {ruleN} rounds is a small sample
              {top.n > 1 ? `, and ${top.n} of them come from one match against ${top.opponent}` : ""}.
            </p>
          )}
          <p className="aside">
            {ev.rule.applies
              ? `With anyone A-side: A in ${ev.rule.no.A ?? 0} of ${ruleNo}.`
              : `With nobody A-side: B in ${ev.rule.yes.B ?? 0} of ${ruleYes}.`}
          </p>
        </li>

        {ev.tell && tellN > 0 && (
          <li className="signal">
            <h3>
              {ev.tell.player} in {ev.tell.where}
            </h3>
            <p>
              When {ev.tell.player} was in {ev.tell.where} at {freezeClock}:{" "}
              <b>
                {site} in {ev.tell.counts[site] ?? 0} of {tellN}
              </b>
              .
            </p>
          </li>
        )}

        <li className="signal">
          <h3>Rounds that looked like this</h3>
          <p>
            The {look.length} closest {team} setups at {freezeClock}: <b>{site} in {lookHits} of {look.length}</b>.
          </p>
          <button type="button" className="toggle" aria-pressed={ghosts} onClick={() => onGhosts(!ghosts)}
            aria-keyshortcuts="G">
            {ghosts ? "Hide" : "Show"} them on the map <kbd aria-hidden="true">G</kbd>
          </button>
          <ul className="rounds">
            {look.map((r) => (
              <li key={r.series + r.round}>
                <span className={`pill site-${r.site}`}>{r.site}</span>
                <span>v {r.opponent.replace(/ \(\d+\)$/, "")}</span>
                <span className="muted num">
                  {new Date(r.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · R{r.round}
                </span>
              </li>
            ))}
          </ul>
        </li>

      </ol>

      <details className="kills">
        <summary>Round log</summary>
        <ol>
          {drill.kills.map((k, i) => (
            <li key={i}>
              <span className="num muted">{formatClock(Math.max(0, drill.roundClock - k.t))}</span>{" "}
              <span className={name(k.killer)?.side}>{name(k.killer)?.name}</span>{" "}
              <span className="muted">{k.weapon ?? "—"}</span>{" "}
              <span className={name(k.victim)?.side}>{name(k.victim)?.name}</span>
            </li>
          ))}
          <li>
            <span className="num muted">{plantClock}</span> {planter} plants {site}
          </li>
        </ol>
      </details>

      <details className="method">
        <summary>How these numbers are made</summary>
        <ul>
          <li>Pool: {drill.method.pool}.</li>
          <li>Left out: {drill.method.excluded}.</li>
          <li>Site: {drill.method.site}. Region: {drill.method.regions}.</li>
          <li>Movement: {drill.method.positions}.</li>
          <li>Round start: {drill.method.start}.</li>
          <li>Look-alikes: rounds whose five positions at {freezeClock} are closest to this one (mean distance to the nearest player, both ways).</li>
        </ul>
      </details>

      <div className="actions">
        <button type="button" className="primary" onClick={onRestart}>Run it again</button>
      </div>
    </div>
  );
}
