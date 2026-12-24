// The end of a stay-or-leave match (internal/design/stay-end*.png): every round as a small
// table in its mid group, the two ways to be wrong for you and for the real team, and how often
// the defender nearest a quiet site stayed: the pros against you, by how many were in mid.

import { useEffect, useMemo, useRef, useState } from "react";
import type { SessionInfo, StayRecord } from "../session";
import { fit, pad, project, tiltStyle } from "../table/camera";
import { LitFloor } from "../table/LitFloor";
import { floorBox, useSize } from "../table/measure";
import { renderSlab } from "../table/slab";
import { deathTime, positionAt } from "../tape";
import { shortTeam } from "../teams";
import { mapTitle } from "../quiet/data";
import type { Cell, MapData, StayDrill, XY } from "../types";
import { caption, ofWords, stayedByGroup, stayHeadline, tallies, yourSpan, type Group, type StayEndRound } from "./end";
import { loadMine } from "./mine";
import { GROUP_NAMES } from "./story";
import "../table/table.css";
import "../end/end.css";
import "./stay.css";
import { NameMark } from "../name";

const TILT = 40;
const PHONE_MAX = 760;
type Round = { drill: StayDrill; map: MapData };

interface Props { rounds: Round[]; records: StayRecord[]; next: SessionInfo | null; onNext: () => void }

export function StayEnd({ rounds, records, next, onNext }: Props) {
  const [pros, setPros] = useState<[Cell, Cell, Cell] | null>(null);
  useEffect(() => {
    fetch("/derived/stay.json").then((r) => r.json()).then((j) => setPros(j.pros)).catch(() => setPros(null));
  }, []);
  const [ref, size] = useSize<HTMLDivElement>();
  const phone = size.w > 0 && size.w < PHONE_MAX;
  const map = rounds[0].map;
  const slab = useMemo(() => renderSlab(map, 1600), [map]);

  // this match, in round order: what you chose next to what happened
  const played = rounds.flatMap(({ drill: d }): (StayEndRound & { d: StayDrill })[] => {
    const rec = records.find((r) => r.drill === d.id);
    if (!rec) return [];
    return [{ d, n: d.source.round, group: d.stay.group, stay: rec.stay, came: d.plant.site === d.stay.site, did: d.stay.did }];
  });
  const groups = [0, 1, 2].map((g) => played.filter((r) => r.group === g));
  const t = tallies(played);
  const team = shortTeam(rounds[0].drill.defend.name);
  const title = played.length ? stayHeadline(played) : "Nothing played yet.";

  // yours over every match on this device; no point for a group you haven't played
  const mine = useMemo(() => Object.values(loadMine()), []);
  const you = stayedByGroup(mine.length ? mine : played);
  const span = yourSpan(mine.length, new Set(mine.map((m) => m.session)).size);

  // the main button answers the question: Quiet sites at the last round where they came
  const lastCame = [...played].reverse().find((r) => r.came) ?? played[played.length - 1];
  const quietHref = lastCame ? `?quiet=${lastCame.d.map}-${lastCame.d.stay.site}` : "?quiet=";
  const goQuiet = () => { window.location.search = quietHref; };
  const nextLabel = next ? `Next: ${mapTitle(next.map)}, ${next.defend ? `as ${shortTeam(next.defend)}` : `against ${shortTeam(next.attack)}`}` : null;
  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => { main.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Enter" || e.key === " ") && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
        e.preventDefault();
        goQuiet();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quietHref]);

  // columns: a group with no rounds is narrower; the rest by how many tables they hold across
  const across = (n: number) => (n <= 1 ? 1 : n <= 4 ? 2 : 3);
  const fr = groups.map((g) => (g.length ? across(g.length) : 0.46));

  const tally = phone ? (
    <table className="st-tally">
      <thead><tr><th /><th>You</th><th>{team}</th></tr></thead>
      <tbody>
        <tr><th>Left, and they came</th><td>{t.you.leftCame}</td><td>{t.real.leftCame}</td></tr>
        <tr><th>Stayed, and nobody came</th><td>{t.you.stayedNone}</td><td>{t.real.stayedNone}</td></tr>
      </tbody>
    </table>
  ) : (
    <dl className="st-dl">
      <div><dt>Left, and they came</dt><dd><b className="is-you">You {t.you.leftCame}</b><b>{team} {t.real.leftCame}</b></dd></div>
      <div><dt>Stayed, and nobody came</dt><dd><b className="is-you">You {t.you.stayedNone}</b><b>{team} {t.real.stayedNone}</b></dd></div>
    </dl>
  );

  const figures = (g: typeof played) => g.map((r) => {
    const c = caption(r);
    return (
      <figure key={r.d.id}>
        <MiniTable map={map} slab={slab} d={r.d} />
        <figcaption>{c.round} <b>{c.you}</b> <em className={r.came ? "is-hit" : undefined}>{c.them}</em></figcaption>
      </figure>
    );
  });

  const foot = (
    <footer className="st-endfoot">
      <p><b>Look at mid before you leave.</b> The more of them there, the more the pros stay.</p>
      <div className="en-go">
        {nextLabel && <button type="button" className="tb-btn" onClick={onNext}>{nextLabel}</button>}
        <button ref={main} type="button" className="en-main-btn" onClick={goQuiet}>Quiet sites, every map</button>
      </div>
    </footer>
  );

  return (
    <div ref={ref} className={`tb en st-end${phone ? " is-phone" : ""}`} data-ready={pros ? "1" : "0"}>
      <NameMark className="en-name-mark" />
      <header className="en-head">
        <h1>{title}</h1>
        {tally}
      </header>

      {phone ? (
        <>
          {groups.map((g, i) => (
            <section key={i} className="st-group">
              <h2>{GROUP_NAMES[i]}{!g.length && <small>Not in this match</small>}</h2>
              {g.length > 0 && <div className="st-grid">{figures(g)}</div>}
              <ul className="st-bars">
                {pros && <li><span>Pros stayed</span><i><b style={{ width: `${(100 * pros[i][0]) / pros[i][1]}%` }} /></i><em>{Math.round((100 * pros[i][0]) / pros[i][1])}%</em></li>}
                {you[i][1] > 0 && <li className="is-you"><span>You stayed</span><i><b style={{ width: `${(100 * you[i][0]) / you[i][1]}%` }} /></i><em>{ofWords(you[i])}</em></li>}
              </ul>
            </section>
          ))}
          {span && <p className="st-span">{span}</p>}
          {foot}
        </>
      ) : (
        <>
          <div className="st-cols" style={{ gridTemplateColumns: fr.map((f) => `minmax(0, ${f}fr)`).join(" ") }}>
            {groups.map((g, i) => (
              <section key={i} className={g.length ? undefined : "is-empty"}>
                <h2>{GROUP_NAMES[i]}</h2>
                {g.length
                  ? <div className="st-grid" style={{ gridTemplateColumns: `repeat(${across(g.length)}, minmax(0, 1fr))` }}>{figures(g)}</div>
                  : <p className="st-none">Not in this match</p>}
              </section>
            ))}
          </div>
          <section className="st-chart" aria-label="How often the defender nearest the quiet site stayed">
            <p><span>How often the defender nearest the quiet site <b>stayed</b></span><small>Pros: 130 matches, maps with a mid{span ? ` · ${span}` : ""}</small></p>
            {pros && <Chart pros={pros} you={you} fr={fr} />}
          </section>
          {foot}
        </>
      )}
      <p className="sr-only" aria-live="polite">
        {title} You: left and they came {t.you.leftCame}, stayed and nobody came {t.you.stayedNone}. {team}: {t.real.leftCame} and {t.real.stayedNone}.
      </p>
    </div>
  );
}

/** One round, small: the attackers, you, and the quiet side lit (mid half lit). */
function MiniTable({ map, slab, d }: { map: MapData; slab: string; d: StayDrill }) {
  const [ref, s] = useSize<HTMLDivElement>();
  const box = useMemo(() => pad(floorBox(map), 0.004), [map]);
  const cam = s.w > 0 && s.h > 0 ? fit(box, { x: 2, y: 4, w: s.w - 4, h: s.h - 8 }, TILT, 1500) : null;
  const at = (id: string): XY | null => {
    const dead = deathTime(d.kills, id);
    if (dead != null && dead <= d.freezeAt) return null;
    return positionAt(d.tracks[id] ?? [], d.freezeAt);
  };
  const k = cam ? Math.max(4, Math.min(8, cam.K * 0.026)) : 5;
  const c = Math.cos((TILT * Math.PI) / 180);
  const puck = (xy: XY, key: string, you = false) => {
    const [x, y] = project(cam!, xy[0], xy[1]);
    const r = you ? k * 1.1 : k, h = r * 0.36;
    return (
      <g key={key} className={you ? "tb-you" : undefined}>
        <path className="tb-puck-side" d={`M${x - r},${y - h} v${h} a${r},${r * c} 0 0 0 ${2 * r},0 v-${h}`} />
        <ellipse className="tb-puck-top" cx={x} cy={y - h} rx={r} ry={r * c} />
      </g>
    );
  };
  const you = at(d.stay.you.id);
  return (
    <div ref={ref} className="st-mini">
      {cam && (
        <>
          <div className="tb-floor" style={tiltStyle(cam)}>
            <LitFloor map={map} slab={slab} cam={cam} lit={[d.stay.site]} half="Mid" dark={0.62} />
          </div>
          <svg className="tb-overlay" width={s.w} height={s.h} role="img"
            aria-label={`Round ${d.source.round}: ${d.stay.site} quiet, ${d.stay.mid} in mid`}>
            <g className="tb-pucks">
              {d.players.filter((p) => p.side === "attack").map((p) => { const xy = at(p.id); return xy ? puck(xy, p.id) : null; })}
              {you && puck(you, "you", true)}
            </g>
          </svg>
        </>
      )}
    </div>
  );
}

/** The pros in ivory, you in blue, one point per mid group, under that group's column. */
function Chart({ pros, you, fr }: { pros: Cell[]; you: Cell[]; fr: number[] }) {
  const [ref, s] = useSize<HTMLDivElement>();
  if (!s.w) return <div ref={ref} className="st-plot" />;
  const sum = fr.reduce((a, b) => a + b, 0);
  const X = (i: number) => (s.w * (fr.slice(0, i).reduce((a, b) => a + b, 0) + fr[i] / 2)) / sum;
  const top = 30, bottom = 34;
  const Y = (v: number) => top + (1 - v) * (s.h - top - bottom);
  const P = pros.map((v, i) => ({ i, x: X(i), y: Y(v[0] / v[1]), v }));
  const U = you.map((v, i) => ({ i, x: X(i), y: Y(v[1] ? v[0] / v[1] : 0), v })).filter((p) => p.v[1] > 0);
  const line = (pts: { x: number; y: number }[]) => pts.map((q, i) => `${i ? "L" : "M"}${q.x},${q.y}`).join("");
  // the higher of the two points carries its label above, the lower below
  const above = (i: number) => { const u = U.find((q) => q.i === i); return !u || P[i].y <= u.y; };
  return (
    <div ref={ref} className="st-plot">
      <svg width={s.w} height={s.h} aria-hidden="true">
        {[0.25, 0.5, 0.75].map((v) => <line key={v} className="grid" x1={0} x2={s.w} y1={Y(v)} y2={Y(v)} />)}
        <path className="pros" d={line(P)} />
        {U.length > 1 && <path className="you" d={line(U)} />}
        <g className="pros">
          {P.map((p) => (
            <g key={p.i}>
              <circle cx={p.x} cy={p.y} r={4} />
              <text x={p.x} y={above(p.i) ? p.y - 13 : p.y + 25}>
                {Math.round((100 * p.v[0]) / p.v[1])}%{p.i === 0 && <tspan dx={4}>of the pros</tspan>}
              </text>
            </g>
          ))}
        </g>
        <g className="you">
          {U.map((p, k) => (
            <g key={p.i}>
              <circle cx={p.x} cy={p.y} r={6} />
              <text x={p.x} y={above(p.i) ? p.y + 25 : p.y - 13}>
                {k === 0 && <tspan className="lab" dx={0}>You: </tspan>}{ofWords(p.v)}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}

export type { Group };
