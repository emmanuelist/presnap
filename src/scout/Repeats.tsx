// ?repeats: "Players repeat. Plans don't." (internal/design/repeat.png). Every habit named from earlier
// matches only, then counted in the next match. Ivory: before. Orange: the next match. Grey: guessing what
// everyone else does most, which needs no scouting.

import { useEffect, useMemo } from "react";
import { mapTitle } from "../quiet/data";
import { lastScout, Nav } from "../nav";
import { DEFAULT_PAGE, type Pair, type ScoutIndex, type Scouting } from "./data";
import "../table/table.css";
import "./repeats.css";

export type RepeatRow = { group: "players" | "plans"; before?: number; nextMatch: [number, number]; everyoneElsesFavourite?: [number, number] };
/** A team's tempo, carried over: slope x spread of teams before, in seconds (pipeline/scout.py team_style). */
export type Style = { slope: number; correlation: number; spread: number; carried: number; pairs: number };
export type Repeats = Record<string, RepeatRow> & { style?: Style; matches?: number };

const GROUPS: [string, string, [string, string][]][] = [
  ["What a player does", "Worth your review time", [["agent", "Same agent on this map"], ["operator", "Who has the Operator"]]],
  ["The same ability from the same spot", "By how often a player did it before", [
    ["spot5", "8 or more in 10"], ["spot4", "7 to 8 in 10"], ["spot3", "6 to 7 in 10"], ["spot2", "5 to 6 in 10"], ["spot1", "4 to 5 in 10"], ["spot0", "Under 4 in 10"]]],
  ["What a team plans", "Everyone else's rounds tell you as much", [
    ["site", "The site they plant"], ["spike", "Where the spike goes down"], ["defenders", "Defenders per side, at 1:20"],
    ["attackers", "Attackers per side, at 1:20"], ["operator-spot0", "Where the Operator stands"]]],
];

const pct = (c: [number, number]) => Math.round((100 * c[0]) / c[1]);

// ── the second test: the same method on Game Changers, one table under the chart ──
const add = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]];
/** "Same ability, same spot, 4 or more in 10 before": every band from 40% up. */
const fourUp = (r: Repeats, k: "nextMatch" | "everyoneElsesFavourite") =>
  ["spot1", "spot2", "spot3", "spot4", "spot5"].map((b) => r[b]?.[k] as Pair | undefined).reduce<Pair | null>((s, x) => (s && x ? add(s, x) : null), [0, 0]);
export interface SecondRow { label: string; sub?: string; first: Pair | null; second: Pair | null; guess: Pair | null; plan?: boolean }
export function secondTest(first: Repeats, second: Repeats): SecondRow[] {
  return [
    { label: "Same agent on this map", first: first.agent?.nextMatch ?? null, second: second.agent?.nextMatch ?? null, guess: second.agent?.everyoneElsesFavourite ?? null },
    { label: "Same ability, same spot", sub: "4 or more in 10 before", first: fourUp(first, "nextMatch"), second: fourUp(second, "nextMatch"), guess: fourUp(second, "everyoneElsesFavourite") },
    { label: "Who has the Operator", first: first.operator?.nextMatch ?? null, second: second.operator?.nextMatch ?? null, guess: null },
    { label: "The site they plant", first: first.site?.nextMatch ?? null, second: second.site?.nextMatch ?? null, guess: second.site?.everyoneElsesFavourite ?? null, plan: true },
  ];
}
/** "The forecast ran 138 rounds low over 429 nights: it said 3,787 of 7,723, and 3,925 came back." */
export function forecastWords(h: ScoutIndex["honesty"], nights: number) {
  const d = h.cameBack - h.said;
  const off = d === 0 ? "came out even" : `ran ${Math.abs(d).toLocaleString("en-US")} ${Math.abs(d) === 1 ? "round" : "rounds"} ${d > 0 ? "low" : "high"}`;
  return `The forecast ${off} over ${nights.toLocaleString("en-US")} ${nights === 1 ? "night" : "nights"}: it said ${h.said.toLocaleString("en-US")} of ${h.rounds.toLocaleString("en-US")}, and ${h.cameBack.toLocaleString("en-US")} came back.`;
}

function SecondTest({ first, second, season }: { first: Repeats; second: Repeats; season: ScoutIndex }) {
  const cell = (c: Pair | null, next = false) => (
    <td className={next ? "is-next" : undefined}>{c ? <><b>{pct(c)}%</b><small>{n(c[0])} of {n(c[1])}</small></> : <small>doesn't apply</small>}</td>
  );
  return (
    <section className="rp-second" aria-labelledby="rp-second">
      <h2 id="rp-second">The second test: Game Changers</h2>
      <p>Then we ran the same method, unchanged, on {second.matches ? `${n(second.matches)} ` : ""}matches it had never read: Game Changers North America, 2025 and 2026. Players repeat there too, though less often. Plans still don't.</p>
      <table>
        <thead>
          <tr>
            <th scope="col">What was named before the match</th>
            <th scope="col">First test<small>VCT{first.matches ? `, ${n(first.matches)} matches` : ""}</small></th>
            <th scope="col">Second test<small>Game Changers{second.matches ? `, ${n(second.matches)} matches` : ""}</small></th>
            <th scope="col">Guessing<small>Game Changers</small></th>
          </tr>
        </thead>
        <tbody>
          {secondTest(first, second).map((r) => (
            <tr key={r.label} className={r.plan ? "is-plan" : undefined}>
              <th scope="row">{r.label}{r.sub && <small>{r.sub}</small>}</th>
              {cell(r.first)}{cell(r.second, true)}{cell(r.guess)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="rp-second-foot">{forecastWords(season.honesty, season.pages)}</p>
    </section>
  );
}
const n = (x: number) => x.toLocaleString("en-US");
const at = (x: number) => `${Math.max(0, Math.min(100, x * 100))}%`;

export function RepeatsPage({ scouting, repeats, second = null }: { scouting: Scouting; repeats: Repeats; second?: Repeats | null }) {
  const index = scouting.seasons[0];
  const gc = scouting.seasons.find((s) => s.comp === "gc");
  const h = index.honesty;
  const back = useMemo(() => {
    const key = lastScout() ?? DEFAULT_PAGE;
    const [slug, map] = key.split(".");
    const team = scouting.seasons.flatMap((s) => s.teams).find((t) => t.slug === slug);
    return { key, name: team ? `${team.name} on ${mapTitle(map)}` : "Opponents" };
  }, [scouting]);
  useEffect(() => { document.title = "Players repeat. Plans don't. – Presnap"; return () => { document.title = "Presnap"; }; }, []);

  return (
    <div className="tb rp" data-ready="1">
      <Nav here="opponents" />
      <main className="rp-main">
        <a className="rp-back" href={`?scout=${back.key}`}>{back.name}</a>
        <h1>Players repeat. Plans don't.</h1>
        <p className="rp-lede">We named every habit from earlier matches only, then counted it in the next match. {repeats.matches ? `${repeats.matches} matches, ` : ""}VCT Americas and Masters Toronto 2025.</p>

        <div className="rp-chart">
          <ul className="rp-key" aria-label="Key">
            <li><i className="dot is-before" />Before the match</li>
            <li><i className="dot is-next" />In the next match</li>
            <li><i className="tick" />Guessing what everyone else does most</li>
          </ul>
          <div className="rp-axis" aria-hidden="true"><span /><div>{[0, 25, 50, 75, 100].map((x) => <em key={x} style={{ left: `${x}%` }}>{x}%</em>)}</div><span /></div>
          {GROUPS.map(([title, sub, rows]) => (
            <section key={title}>
              <h2>{title}<small>{sub}</small></h2>
              <ul>
                {rows.map(([k, label]) => {
                  const r = repeats[k] as RepeatRow | undefined;
                  if (!r) return null;
                  const next = r.nextMatch[0] / r.nextMatch[1];
                  const fav = r.everyoneElsesFavourite ? r.everyoneElsesFavourite[0] / r.everyoneElsesFavourite[1] : null;
                  const desc = `${label}: ${pct(r.nextMatch)}% in the next match, ${n(r.nextMatch[0])} of ${n(r.nextMatch[1])}`
                    + (r.before !== undefined ? `; ${Math.round(r.before * 100)}% before` : "")
                    + (r.everyoneElsesFavourite ? `; everyone else's favourite ${pct(r.everyoneElsesFavourite)}%, ${n(r.everyoneElsesFavourite[0])} of ${n(r.everyoneElsesFavourite[1])}` : "");
                  return (
                    <li key={k} aria-label={desc}>
                      <span className="rp-label" aria-hidden="true">{label}</span>
                      <div className="rp-plot" aria-hidden="true">
                        {[0, 25, 50, 75, 100].map((x) => <b key={x} style={{ left: `${x}%` }} />)}
                        {fav !== null && <i className="tick" style={{ left: at(fav) }} />}
                        {r.before !== undefined && <i className="span" style={{ left: at(Math.min(r.before, next)), width: `${Math.abs(r.before - next) * 100}%` }} />}
                        {r.before !== undefined && <i className="dot is-before" style={{ left: at(r.before) }} />}
                        <i className="dot is-next" style={{ left: at(next) }} />
                      </div>
                      <span className="rp-val" aria-hidden="true"><b>{pct(r.nextMatch)}%</b>{n(r.nextMatch[0])} of {n(r.nextMatch[1])}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        {second && gc && <SecondTest first={repeats} second={second} season={gc} />}

        <aside className="rp-notes">
          <h2>How to read it</h2>
          <p>The grey line needs no scouting: it's what everyone else does most on that map. A habit is worth knowing when the orange dot is well to the right of it.</p>
          <h2>What to do with it</h2>
          <p>Scout the players: their agents, who has the Operator, the spots they use. For the site, read the round: who is where at 1:20.</p>
          <p className="rp-links"><a href="?quiet=">Quiet sites</a><a href="?rehearse">Rehearse a match</a></p>
          <h2>Does it hold up?</h2>
          <p>For each of {n(index.pages)} nights we made the forecast from matches played before it. It said {n(h.said)} rounds of {n(h.rounds)}. It came back in {n(h.cameBack)}. Plain percentages said {n(h.plain)}.</p>
          <p>One finding on one night can still be off, by {Math.round(h.miss)} points on average.</p>
          {repeats.style && <p>Teams do have a style: a slow team stays slow, by about {Math.round(repeats.style.carried)} seconds. That's too little to call a round by.</p>}
        </aside>
      </main>
    </div>
  );
}
