import { useEffect, useMemo, useRef, useState } from "react";
import type { RoundRecord, SessionInfo } from "../session";
import { deathTime, positionAt } from "../tape";
import { shortTeam } from "../teams";
import type { Drill, MapData, Site, XY } from "../types";
import { fit, pad, project, tiltStyle, type Cam } from "../table/camera";
import { ChipStacks, type PlacedStack } from "../table/Chips";
import { overlaps, type Rect2 } from "../table/layout";
import { LitFloor } from "../table/LitFloor";
import { floorBox, textW, useSize } from "../table/measure";
import { floorMask, renderSlab } from "../table/slab";
import { slideApart, stackChips, type ChipIn } from "../table/stacks";
import { zonesOf } from "../table/zones";
import { isQuiet, loadQuiet, loadQuietRows, mapTitle, type QuietIndex, type QuietRow } from "../quiet/data";
import { aside, comparison, countSite, headline, heroIndex, mapPoint, type Cell, type EndRound } from "./story";
import "../table/table.css";
import "./end.css";

// The end of a match: every round of the session as a small table, the round that
// teaches the most as a large one, and the words for what happened.

const TILT = 42;
const SITES: Site[] = ["A", "B", "C"];
const ATTACK = "#ff6a3d";
/** below this table scale (px per map width) the zone label has no room: on at 1440×900, off at 1280×720 */
const ZONE_LABEL_K = 480;

export type EndProps = {
  session: SessionInfo;
  rounds: { drill: Drill; map: MapData }[];
  records: RoundRecord[];
  next: SessionInfo | null;
  onNext: () => void;
};

/** What the end screen needs from one drill. */
function endRound(d: Drill): EndRound {
  const looks = d.evidence.lookalikes;
  const tally = new Map<Site, number>();
  for (const l of looks) tally.set(l.site, (tally.get(l.site) ?? 0) + 1);
  const [site, agree] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0] ?? [d.plant.site, 0];
  return {
    n: d.source.round, site: d.plant.site, quiet: (d.atStop?.quiet ?? []) as Site[], defenders: d.atStop?.defenders ?? {},
    score: d.source.score, plantLeft: d.roundClock - d.plant.t, how: d.outcome.how, attackersWon: d.outcome.attackersWon,
    footage: { site, agree, of: looks.length },
  };
}

/** Who stood where at the stop: attackers, and the defenders on the given sides. */
function atStop(d: Drill, sides: string[]) {
  const alive = (id: string) => (deathTime(d.kills, id) ?? Infinity) > d.freezeAt;
  const at = (id: string) => positionAt(d.tracks[id] ?? [], d.freezeAt);
  const names = new Set(sides.flatMap((q) => d.atStop?.defenders[q] ?? []));
  const pick = (side: "attack" | "defend") => d.players
    .filter((p) => p.side === side && alive(p.id) && (side === "attack" || names.has(p.name)))
    .flatMap((p) => { const xy = at(p.id); return xy ? [{ name: p.name, at: xy }] : []; });
  return { attackers: pick("attack"), guards: pick("defend") };
}

const clockS = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function EndScreen({ rounds, records, next, onNext }: EndProps) {
  const [quiet, setQuiet] = useState<QuietIndex | null>(null);
  const [rows, setRows] = useState<QuietRow[] | null>(null);
  const map = rounds[0].map;
  useEffect(() => {
    loadQuiet().then(setQuiet).catch(() => {});
    loadQuietRows(map.map).then((r) => setRows(r.clocks["1:20"] ?? [])).catch(() => setRows([]));
  }, [map.map]);

  const drills = rounds.map((r) => r.drill);
  const ers = useMemo(() => drills.map(endRound), [drills]);
  const siteOrder = useMemo(() => SITES.filter((q) => map.sites.some((s) => s.super === q)), [map]);
  const hi = heroIndex(ers);
  const hero = ers[hi];
  const hit = hero.quiet.includes(hero.site);
  const q = countSite(hero, siteOrder);
  const first = drills[0];
  const attack = shortTeam(first.attack.name), defend = shortTeam(first.defend.name);
  const ctx = {
    mapName: first.mapName, attack, defend, siteCount: siteOrder.length, mapOrder: siteOrder,
    share: (s: Site) => { const v = quiet?.table[map.map]?.[s]?.["1:20"]; return v ? v[0] / v[1] : null; },
  };
  const words = aside(ers, ctx);
  const title = headline(ers, siteOrder.length);
  const cmp = quiet && q ? comparison(quiet.table, map.map, q, hit) : [];

  // the chips on the large table: every earlier round (any team) with the same quiet site, then this match's
  const start = first.source.start ?? `${first.source.date}T00:00:00Z`;
  const earlier = useMemo(() => (rows && q ? rows.filter((r) => r.w < start && isQuiet(r, q)) : []), [rows, q, start]);
  const chips = useMemo<(ChipIn & { site: Site })[]>(() => {
    if (!q) return [];
    const mine = ers.flatMap((r, i) => (r.quiet.includes(q) ? [{ key: `m${i}`, at: drills[i].plant.at, real: true, site: r.site }] : []));
    const all = [...earlier.map((r, i) => ({ key: `e${i}`, at: r.plant, real: false, site: r.site })), ...mine];
    return all.map((c, i) => ({ ...c, order: i }));
  }, [earlier, ers, drills, q]);

  const recordOf = (d: Drill) => records.find((r) => r.drill === d.id);
  const you = drills.map((d) => recordOf(d)?.right);
  const foot = ers.map((r) => r.footage.site === r.site);
  const slab = useMemo(() => renderSlab(map, 2400), [map]);

  const main = useRef<HTMLButtonElement>(null);
  useEffect(() => { main.current?.focus({ preventScroll: true }); }, []);
  const quietHref = `?quiet=${map.map}-${q ?? siteOrder[0]}`;
  const goQuiet = () => { window.location.search = quietHref; };
  const nextLabel = next ? `Next: ${mapTitle(next.map)}, ${next.defend ? `as ${shortTeam(next.defend)}` : `against ${shortTeam(next.attack)}`}` : null;
  // Enter or Space takes the main button, wherever the focus is
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Enter" || e.key === " ") && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
        e.preventDefault();
        if (next) onNext(); else goQuiet();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, onNext]);

  const caption = (i: number, big: boolean) => {
    const r = ers[i], rec = recordOf(drills[i]);
    return (
      <figcaption>
        <div><b className="num">{r.score.attack}{"\u2013"}{r.score.defend}</b>Round {r.n}{big && mapPoint(r) ? ", map point" : ""}</div>
        <p>
          <i className={rec ? (rec.right ? "on" : "") : "is-open"} aria-hidden="true" />
          {rec ? (big ? <>You called <b>{rec.call}</b> in {clockS(rec.ms)}</> : <>You: <b>{rec.call}</b> <small>{clockS(rec.ms)}</small></>) : "Not played"}
        </p>
      </figcaption>
    );
  };
  const others = ers.map((_, i) => i).filter((i) => i !== hi);

  return (
    <div className="tb en" data-ready={rows && quiet ? "1" : "0"}>
      <span className="en-name-mark">Presnap</span>
      <header className="en-head">
        <h1>{title}</h1>
        <div className="en-scores">
          <div className="is-you"><span><b>You</b> {you.filter(Boolean).length} of {ers.length}</span><Ticks on={you} /></div>
          <div><span><b>The footage</b> {foot.filter(Boolean).length} of {ers.length}</span><Ticks on={foot} /></div>
        </div>
      </header>
      {others.length > 0 && (
        <div className="en-strip" style={{ "--n": others.length } as React.CSSProperties}>
          {others.map((i) => (
            <figure key={drills[i].id}>
              <EndTable map={map} slab={slab} d={drills[i]} er={ers[i]} order={siteOrder} hero={false} chips={[]} />
              {caption(i, false)}
            </figure>
          ))}
        </div>
      )}
      <div className="en-main">
        <figure className="en-hero">
          <EndTable map={map} slab={slab} d={drills[hi]} er={hero} order={siteOrder} hero chips={chips} count={q} />
          {caption(hi, true)}
        </figure>
        <aside>
          <h2>{words.heading}</h2>
          <p>{words.text.join(" ")}</p>
          {cmp.length > 0 && (
            <div className="en-cmp">
              <h3>Quiet at 1:20, planted there anyway</h3>
              <ul>{cmp.map((c) => <Row key={c.map + c.site} name={`${mapTitle(c.map)} ${c.site}`} v={c.v} />)}</ul>
            </div>
          )}
          <div className="en-go">
            {next && <button ref={main} type="button" className="en-main-btn" onClick={onNext}>{nextLabel}</button>}
            <button ref={next ? undefined : main} type="button" className={next ? "tb-btn" : "en-main-btn"} onClick={goQuiet}>Quiet sites, every map</button>
          </div>
        </aside>
      </div>
      <p className="sr-only" aria-live="polite">{title} {words.heading} {words.text.join(" ")}</p>
    </div>
  );
}

/** One tick per round: filled when right, hollow when wrong, dashed when not played yet. */
function Ticks({ on }: { on: (boolean | undefined)[] }) {
  return <ul>{on.map((x, i) => <li key={i} className={x === undefined ? "is-open" : x ? "on" : ""} />)}</ul>;
}

/** Ticks a comparison row holds across before it adds a row: the narrowest panel (1024 px) at 3 px a tick. */
const ROW_COLS = 80;

/** One tick per quiet round, in two rows; orange where they planted there anyway. */
function Row({ name, v }: { name: string; v: Cell }) {
  // two rows while they fit the panel, then more and thinner rows (Lotus B has 504 quiet rounds)
  const rows = Math.max(2, Math.ceil(v[1] / ROW_COLS));
  return (
    <li>
      <span>{name}</span>
      <i className={`nw-row en-row${rows > 2 ? " is-dense" : ""}`} style={{ gridTemplateRows: `repeat(${rows}, var(--row-h))` }} aria-hidden="true">
        {Array.from({ length: v[1] }, (_, i) => <b key={i} className={i < v[0] ? "is-hit" : ""} />)}
      </i>
      <em className="num">{v[0]} of {v[1]}</em>
    </li>
  );
}

type Label = { x: number; y: number; w: number; h: number };
const box = (l: Label): Rect2 => ({ x0: l.x - l.w / 2, y0: l.y - l.h, x1: l.x + l.w / 2, y1: l.y + 4 });

/** Group names that stand close together into one label, as "JonahP, JAWGEMO, trent". */
function groupNames(ps: { name: string; x: number; y: number }[], d: number) {
  const out: { names: string[]; xs: number[]; ys: number[] }[] = [];
  for (const p of [...ps].sort((a, b) => a.x - b.x)) {
    const g = out.find((q) => q.xs.some((x, i) => Math.hypot(x - p.x, q.ys[i] - p.y) < d));
    if (g) { g.names.push(p.name); g.xs.push(p.x); g.ys.push(p.y); } else out.push({ names: [p.name], xs: [p.x], ys: [p.y] });
  }
  return out.map((g) => ({ names: g.names, x: g.xs.reduce((a, b) => a + b, 0) / g.xs.length, top: Math.min(...g.ys), bottom: Math.max(...g.ys) }));
}

/**
 * A spot for "3 defenders, 0 attackers": inside the quiet zone, on floor, clear of
 * everything else, as near the middle of the zone as it can be.
 */
function zoneLabelSpot(map: MapData, cam: Cam, side: string, w: number, h: number, avoid: Rect2[], screen: { w: number; h: number }): XY | null {
  const { n, grid } = zonesOf(map);
  const { n: fn, keep } = floorMask(map);
  const floor = (x: number, y: number) => { const i = Math.floor(x * fn), j = Math.floor(y * fn); return i >= 0 && j >= 0 && i < fn && j < fn && keep[j * fn + i] === 1; };
  const zone = (x: number, y: number) => { const i = Math.floor(x * n), j = Math.floor(y * n); return i >= 0 && j >= 0 && i < n && j < n && grid[j * n + i] === side; };
  const cells: XY[] = [];
  const step = 4;
  for (let j = 0; j < n; j += step) for (let i = 0; i < n; i += step) { const x = (i + 0.5) / n, y = (j + 0.5) / n; if (zone(x, y) && floor(x, y)) cells.push([x, y]); }
  if (!cells.length) return null;
  const mid: XY = [cells.reduce((a, c) => a + c[0], 0) / cells.length, cells.reduce((a, c) => a + c[1], 0) / cells.length];
  const c = Math.cos((TILT * Math.PI) / 180);
  const hw = w / 2 / cam.K, hh = h / 2 / (cam.K * c);
  // the centre must be on the zone's floor; the rest of the label may run past it (it carries
  // its own dark outline), but the more of it that sits on the zone, the better
  let best: XY | null = null, bs = Infinity;
  for (const [x, y] of cells) {
    const d = Math.hypot(x - mid[0], y - mid[1]);
    if (d >= bs) continue;
    let off = 0;
    for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) if (!floor(x + (a / 2) * hw, y + b * hh) || !zone(x + (a / 2) * hw, y + b * hh)) off++;
    const score = d + off * 0.012;
    if (score >= bs) continue;
    const [sx, sy] = project(cam, x, y);
    const r: Rect2 = { x0: sx - w / 2, y0: sy - h / 2, x1: sx + w / 2, y1: sy + h / 2 };
    if (r.x0 < 0 || r.x1 > screen.w || r.y0 < 0 || r.y1 > screen.h || avoid.some((q) => overlaps(q, r))) continue;
    best = [sx, sy]; bs = score;
  }
  return best;
}

function EndTable({ map, slab, d, er, order, hero, chips, count }: {
  map: MapData; slab: string; d: Drill; er: EndRound; order: Site[]; hero: boolean;
  chips: (ChipIn & { site: Site })[]; count?: Site | null;
}) {
  const [ref, s] = useSize<HTMLDivElement>();
  const phone = s.w < 480;
  const fbox = useMemo(() => pad(floorBox(map), 0.004), [map]);
  const world = useMemo(() => stackChips(chips), [chips]);
  const most = Math.max(1, ...world.map((q) => q.chips.length));
  const th = hero ? Math.max(1.6, Math.min(4.7, (s.h * 0.24) / most)) : 3;
  const head = hero ? most * th * 0.72 + (phone ? 40 : 52) : 0; // room for the tallest stack and its label
  const cam = s.w > 0 && s.h > 0
    ? fit(fbox, hero ? { x: 6, y: head, w: s.w - 12, h: s.h - head - (phone ? 8 : 14) } : { x: 0, y: 4, w: s.w, h: s.h - 8 }, TILT, 1500)
    : null;
  const c = Math.cos((TILT * Math.PI) / 180);
  const K = cam?.K ?? 0;
  const pr = hero ? Math.max(8, Math.min(14, K * 0.021)) : Math.max(4, Math.min(7.5, K * 0.03));
  const cr = hero ? Math.max(6.5, Math.min(12, K * 0.018)) : Math.max(4, Math.min(7, K * 0.028));
  const who = useMemo(() => atStop(d, count ? [count] : er.quiet), [d, count, er.quiet]);

  // chips: on the large table every earlier round with this quiet side; on a small one, this round's plant
  const stacks = useMemo<(PlacedStack & { site: Site })[]>(() => {
    if (!cam) return [];
    const st = hero ? world : [{ key: "plant", at: d.plant.at, chips: [{ key: "plant", at: d.plant.at, real: true, order: 0 }] }];
    const placed = st.map((q) => { const [x, y] = project(cam, q.at[0], q.at[1]); return { key: q.key, x, y, chips: q.chips, site: (q.chips[0] as ChipIn & { site?: Site }).site ?? d.plant.site }; });
    const xs = slideApart(placed.map((q) => ({ x: q.x, y: q.y, n: q.chips.length })), cr, th, c);
    return placed.map((q, i) => ({ ...q, x: xs[i] }));
  }, [cam, hero, world, d, cr, th, c]);

  if (!cam) return <div ref={ref} className="en-table" />;
  const font = phone ? 13 : 15;
  const P = (xy: XY) => project(cam, xy[0], xy[1]);

  // labels on the tallest stack of each site: "44 of 46 went B before this match", "+3 in it"
  const siteLabels = hero ? order.flatMap((site) => {
    const mine = stacks.filter((q) => q.site === site);
    if (!mine.length) return [];
    const tall = mine.reduce((a, b) => (b.chips.length > a.chips.length ? b : a));
    const n = chips.filter((z) => !z.real && z.site === site).length;
    const m = chips.filter((z) => z.real && z.site === site).length;
    const total = chips.filter((z) => !z.real).length;
    const main = site === er.site;
    const top = tall.y - tall.chips.length * th - cr * c;
    const left = tall.x < s.w / 2;
    return [{ site, n, m, total, main, x: tall.x, top, left, tallN: tall.chips.length }];
  }) : [];

  const avoid: Rect2[] = [
    ...stacks.map((q) => ({ x0: q.x - cr - 2, x1: q.x + cr + 2, y0: q.y - q.chips.length * th - cr * c - 2, y1: q.y + cr * c + 2 })),
    ...siteLabels.map((l) => {
      // as wide as its longer line: the count in 21 px, the words in 14 px
      const words = l.main ? (phone ? ` went ${l.site}` : ` went ${l.site} before this match`) : ` went ${l.site}${l.m ? ` +${l.m}` : ""}`;
      const w = textW(l.main ? `${l.n} of ${l.total}` : String(l.n), '600 21px "IBM Plex Sans Condensed"') + textW(words, '500 14px "IBM Plex Sans Condensed"') + 16;
      return { x0: l.left ? l.x - 14 : l.x - w, x1: l.left ? l.x + w : l.x + 14, y0: l.top - (l.m && l.main ? 52 : 30), y1: l.top };
    }),
    ...map.sites.filter((x) => order.includes(x.super as Site)).map((x) => { const [lx, ly] = P(x.letter ?? x.at); const f = K * 0.085; return { x0: lx - f * 0.4, x1: lx + f * 0.4, y0: ly - f * 0.55, y1: ly + f * 0.45 }; }),
  ];
  const names = hero && K > 440;
  const nameFont = `600 ${font}px "IBM Plex Sans Condensed"`;
  // a name sits above its piece, or below when above is taken
  const placeName = (text: string, x: number, top: number, bottom: number, gapUp: number, gapDown: number) => {
    const w = textW(text, nameFont) + 6;
    const up: Label = { x, y: top - gapUp, w, h: font };
    const down: Label = { x, y: bottom + gapDown + font, w, h: font };
    const clash = (l: Label) => avoid.some((q) => overlaps(q, box(l)));
    const l = clash(up) && !clash(down) ? down : up;
    avoid.push(box(l));
    return l;
  };
  const guardsXY = who.guards.map((p) => ({ name: p.name, xy: P(p.at) }));
  const attackXY = who.attackers.map((p) => ({ name: p.name, xy: P(p.at) }));
  // the pieces themselves are kept clear by every label
  for (const p of [...guardsXY, ...attackXY]) avoid.push({ x0: p.xy[0] - pr - 2, x1: p.xy[0] + pr + 2, y0: p.xy[1] - pr - 6, y1: p.xy[1] + pr * c + 2 });
  // defenders standing together share one label, like the attackers
  const guardGroups = names ? groupNames(guardsXY.map((p) => ({ name: p.name, x: p.xy[0], y: p.xy[1] })), K > 640 ? 34 : 52) : [];
  const guardLabels = guardGroups.map((g) => ({ name: g.names.join(", "), ...placeName(g.names.join(", "), g.x, g.top - pr, g.bottom + pr * c, 6, 4) }));
  const groups = names ? groupNames(attackXY.map((p) => ({ name: p.name, x: p.xy[0], y: p.xy[1] })), K > 640 ? 34 : 52) : [];
  const groupLabels = groups.map((g) => ({ text: g.names.join(", "), ...placeName(g.names.join(", "), g.x, g.top - pr - 4, g.bottom + pr * c, 8, 6) }));
  const zoneText = count ? `${who.guards.length} ${who.guards.length === 1 ? "defender" : "defenders"}, 0 attackers` : "";
  const zoneSpot = hero && count && K > ZONE_LABEL_K
    ? zoneLabelSpot(map, cam, count, textW(zoneText, `600 17px "IBM Plex Sans Condensed"`) + 8, 22, avoid, s)
    : null;

  return (
    <div ref={ref} className="en-table">
      <div className="tb-floor" style={tiltStyle(cam)}>
        <LitFloor map={map} slab={slab} cam={cam} lit={er.quiet} dark={0.55} />
        {map.sites.filter((x) => order.includes(x.super as Site)).map((x) => {
          const at = x.letter ?? x.at;
          return <span key={x.super} className="tb-site en-letter" style={{ left: cam.ox + at[0] * K, top: cam.oy + at[1] * K, fontSize: K * 0.085, color: x.super === er.site ? ATTACK : undefined }}>{x.super}</span>;
        })}
      </div>
      <svg className="tb-overlay" width={s.w} height={s.h} aria-hidden="true">
        {zoneSpot && <text className="en-nobody" x={zoneSpot[0]} y={zoneSpot[1]}>{zoneText}</text>}
        <ChipStacks stacks={stacks} r={cr} th={th} c={c} stagger={hero} count={false} stepMs={hero ? Math.min(100, 2400 / Math.max(1, chips.length)) : 0} />
        {siteLabels.map((l) => {
          const X = l.left ? Math.max(0, l.x - 14) : Math.min(s.w, l.x + 14);
          return (
            <g key={l.site} className="en-count" textAnchor={l.left ? "start" : "end"}>
              {l.tallN > 3 && <line x1={l.x} x2={l.x} y1={l.top - 4} y2={l.top - 16} />}
              <text x={X} y={l.top - (l.m && l.main ? 44 : 22)}>
                <tspan className="n">{l.main ? `${l.n} of ${l.total}` : l.n}</tspan>{" "}
                {l.main ? (phone ? `went ${l.site}` : `went ${l.site} before this match`) : `went ${l.site}`}
                {l.m > 0 && !l.main ? <tspan className="real n"> +{l.m}</tspan> : null}
              </text>
              {l.m > 0 && l.main ? <text x={X} y={l.top - 21} className="real"><tspan className="n">+{l.m}</tspan> in it</text> : null}
            </g>
          );
        })}
        {guardsXY.map((p) => (
          <circle key={p.name} className="en-guard" cx={p.xy[0]} cy={p.xy[1]} r={hero ? pr * 0.78 : Math.max(3, pr * 0.7)} style={{ strokeWidth: hero ? 2.75 : 2 }} />
        ))}
        {[...attackXY].sort((a, b) => a.xy[1] - b.xy[1]).map((p) => {
          const [x, y] = p.xy, lift = hero ? 5 : 3;
          return (
            <g key={p.name}>
              <ellipse cx={x + 2.5} cy={y + 3} rx={pr + 1.5} ry={(pr + 1.5) * c} fill="rgb(0 0 0 / .6)" />
              <path className="tb-puck-side" d={`M${x - pr},${y - lift} v${lift} a${pr},${pr * c} 0 0 0 ${2 * pr},0 v-${lift}`} />
              <ellipse className="tb-puck-top" cx={x} cy={y - lift} rx={pr} ry={pr * c} />
            </g>
          );
        })}
        {guardLabels.map((l) => <text key={l.name} className="en-name is-def" x={l.x} y={l.y}>{l.name}</text>)}
        {groupLabels.map((l) => <text key={l.text} className="en-name" x={l.x} y={l.y}>{l.text}</text>)}
      </svg>
    </div>
  );
}

