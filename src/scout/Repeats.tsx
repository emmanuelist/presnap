// ?repeats: "Players repeat. Plans don't." (internal/design/repeat.png). Every habit named from earlier
// matches only, then counted in the next match. Ivory: before. Orange: the next match. Grey: guessing what
// everyone else does most, which needs no scouting.

import { useEffect, useMemo } from "react";
import { mapTitle } from "../quiet/data";
import { lastScout, Nav } from "../nav";
import { DEFAULT_PAGE, type Scouting } from "./data";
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
const n = (x: number) => x.toLocaleString("en-US");
const at = (x: number) => `${Math.max(0, Math.min(100, x * 100))}%`;

export function RepeatsPage({ scouting, repeats }: { scouting: Scouting; repeats: Repeats }) {
  const index = scouting.seasons[0];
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
