// Opponents: the night before a match, each opponent's habits on one table (internal/design/night-*.png).
// Players repeat, plans don't: the page names who plays what, who has the Operator and the spots they use,
// and beside every "23 of 30" what to expect ("7 in 10").

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MapData } from "../types";
import { fit, pad, project, tiltStyle, type Cam } from "../table/camera";
import { floorBox, textW, useSize } from "../table/measure";
import { liftOf } from "../table/slab";
import { Ground } from "../table/Ground";
import { wedgeFor } from "./wedge";
import { standY } from "../table/camera";
import { ChipStacks } from "../table/Chips";
import { slideApart } from "../table/stacks";
import { overlaps, type Rect2 } from "../table/layout";
import { agentName } from "../table/panels";
import { loadQuiet, mapTitle, type QuietIndex } from "../quiet/data";
import { cellKey } from "../library/data";
import {
  bySide, COMP_NAME, fiveMarks, keyOf, label, leftOutWords, loadPage, nightOn, operatorWords, otherHalf, pageFor, readAddress, seasonOf, sentence, shortDate, stripTitle,
  tenths, topLine, whenLine, writeAddress, type Address, type Comp, type Finding, type Half, type Page, type ScoutIndex, type Scouting, type XY,
} from "./data";
import { lastScout, Nav, rememberScout } from "../nav";
import { DEMO } from "../demo";
import { NotHere } from "../NotHere";
import "../table/table.css";
import "./scout.css";

const TILT = 44;
const PHONE = 760;

type Props = { scouting: Scouting; getMap: (name: string) => Promise<MapData>; repeats: Partial<Record<Comp, Record<string, { nextMatch: [number, number] }>>> };

export function ScoutPage({ scouting, getMap, repeats }: Props) {
  const [addr, setAddr] = useState<Address>(() => readAddress(window.location.search, lastScout() ?? undefined));
  const key = `${addr.team}.${addr.map}.${addr.night}`;
  // the page's own competition: its season totals, its focus team, its Operator numbers
  const index = seasonOf(scouting, addr.team);
  const comp = index.comp;
  const gc = comp === "gc"; // Quiet sites, the library and the drills are VCT only
  const spots = repeats[comp] ?? null;
  const [page, setPage] = useState<Page | null>(null);
  const [missing, setMissing] = useState(false);
  const [map, setMap] = useState<MapData | null>(null);
  const [quiet, setQuiet] = useState<QuietIndex | null>(null);

  useEffect(() => {
    let live = true;
    loadPage(key, comp).then((p) => { if (live) { setPage(p); setMissing(false); } }).catch(() => { if (live) setMissing(true); });
    return () => { live = false; };
  }, [key, comp]);
  useEffect(() => {
    if (!page) return;
    let live = true;
    getMap(page.map).then((m) => { if (live) setMap(m); }).catch(() => {});
    return () => { live = false; };
  }, [page, getMap]);
  useEffect(() => { loadQuiet().then(setQuiet).catch(() => setQuiet(null)); }, []);
  // every state has an address; the Opponents link comes back to the last page
  useEffect(() => { window.history.replaceState(null, "", writeAddress(addr)); }, [addr]);
  // remembered only once it has loaded: a missing page must never become where Opponents leads
  useEffect(() => { if (page && keyOf(page) === key) rememberScout(key); }, [page, key]);

  const set = (a: Partial<Address>) => setAddr((o) => ({ ...o, ...a }));
  const go = (k: string) => { const [team, m, night] = k.split("."); setAddr((o) => ({ ...o, team, map: m, night, pick: null, shown: false })); };
  const team = index.teams.find((t) => t.slug === addr.team);

  const [ref, size] = useSize<HTMLDivElement>();
  const phone = size.w > 0 && size.w < PHONE;
  const panelRef = useRef<HTMLElement>(null);
  const stripRef = useRef<HTMLElement>(null);
  const [frame, setFrame] = useState({ left: 496, strip: 128 });
  useLayoutEffect(() => {
    const measure = () => setFrame({ left: (panelRef.current?.getBoundingClientRect().right ?? 476) + 20, strip: stripRef.current?.getBoundingClientRect().height ?? 128 });
    measure();
    const ro = new ResizeObserver(measure);
    if (panelRef.current) ro.observe(panelRef.current);
    if (stripRef.current) ro.observe(stripRef.current);
    return () => ro.disconnect();
  }, [page, addr.pick, addr.half, phone]);

  // Esc puts a picked row back
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") set({ pick: null }); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (missing && DEMO) return <NotHere />;
  if (missing) return (
    <div className="tb sc" data-ready="1"><p className="sc-state" role="alert">No page for that opponent and map. <a href={`?scout=${scouting.seasons[0].teams[0] ? pageFor(scouting.seasons[0].teams.find((t) => t.slug === "nrg") ?? scouting.seasons[0].teams[0], "haven", "2843069") : ""}`}>NRG on Haven</a></p></div>
  );
  // the same element before and after loading (and the same key), so useSize keeps measuring it
  if (!page || !team) return <div className="tb sc" data-ready="0"><Nav here="opponents" /><div key="map" className="sc-map" ref={ref} /></div>;

  const all = page.series === null;
  const shown = addr.shown && !all;
  const half = addr.half;
  const rows = page.findings.filter((f) => f.side === half);
  const other = otherHalf(page.findings, half);
  const op = half === "defender" ? page.operator : null;
  const pick = typeof addr.pick === "number" ? rows[addr.pick] ?? null : null;
  const opOn = addr.pick === "op" && op ? op : null;
  const left = leftOutWords(page.leftOut.weaker[half === "defender" ? 0 : 1], page.leftOut.shared[half === "defender" ? 0 : 1]);
  const n = page.findings.length;
  const vs = `v\u00a0${page.opponent}`; // "v" never alone on its line
  const toggle = (p: number | "op") => set({ pick: addr.pick === p ? null : p, win: 0 });
  const nights = team.maps[page.map] ?? [];

  const strip = pick && !phone ? <Strip f={pick} shown={shown} opponent={page.opponent} date={page.date} />
    : opOn && !phone ? <OpStrip op={opOn} win={addr.win} shown={shown} map={page.map} onWin={(w) => set({ win: w })} spot={spots?.[`operator-spot${addr.win}`]?.nextMatch ?? null} />
      : pick || opOn ? null : <Honesty index={index} />;

  return (
    <div className={`tb sc${phone ? " is-phone" : ""}${shown ? " is-shown" : ""}`} data-ready={map ? "1" : "0"}>
      <Nav here="opponents" />
      <div key="map" className="sc-map" ref={ref} aria-hidden="true">
        {map && size.w > 0 && (
          <Table map={map} page={page} half={half} rows={rows} pick={pick} op={opOn} win={addr.win} shown={shown} phone={phone}
            w={size.w} h={size.h} left={phone ? 0 : frame.left} strip={phone ? 0 : frame.strip} quiet={gc ? null : quiet} />
        )}
      </div>

      <aside ref={panelRef} className="tb-panel sc-panel" aria-label="The night before">
        <label className="sc-pick sc-when">
          <Words t={topLine(page, index.focus, phone)} />
          <select aria-label="Night" value={page.series ?? "all"} onChange={(e) => go(`${team.slug}.${page.map}.${e.target.value}`)}>
            {[...nights].reverse().map((x) => <option key={x.series} value={x.series}>{shortDate(x.date)}, v {x.opp}{x.findings ? "" : " (nothing to show)"}</option>)}
            {!DEMO && <option value="all">Every match so far</option>}
          </select>
        </label>
        <h1>
          <label className="sc-pick">
            <Words t={page.team.name} />
            <select aria-label="Team" value={team.slug} onChange={(e) => go(pageFor(scouting.seasons.flatMap((s) => s.teams).find((t) => t.slug === e.target.value)!, page.map, page.series ?? "all"))}>
              {scouting.seasons.map((s) => {
                const opts = s.teams.map((t) => <option key={t.slug} value={t.slug}>{t.id === s.focus ? `${t.name}, our own habits` : t.name}</option>);
                return scouting.seasons.length > 1 ? <optgroup key={s.comp} label={COMP_NAME[s.comp]}>{opts}</optgroup> : opts;
              })}
            </select>
          </label>{" "}
          on{" "}
          <label className="sc-pick">
            <Words t={mapTitle(page.map)} />
            <select aria-label="Map" value={page.map} onChange={(e) => go(`${team.slug}.${e.target.value}.${nightOn(team, e.target.value, page.series ?? "all")}`)}>
              {Object.keys(team.maps).map((m) => <option key={m} value={m}>{mapTitle(m)}</option>)}
            </select>
          </label>
        </h1>

        <Five page={page} shown={shown} />

        <div className="sc-tabs" role="tablist" aria-label="Half">
          {([["defender", "When they defend"], ["attacker", "When they attack"]] as [Half, string][]).map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={half === k} onClick={() => set({ half: k, pick: null })}>{t}</button>
          ))}
        </div>

        {(rows.length > 0 || op) && (
          <div className="sc-cols" aria-hidden="true"><span /><span>Before</span><span>Expect</span>{shown && <span className="is-real">{vs}</span>}</div>
        )}
        <ol className="sc-rows">
          {op && (
            <li>
              <button type="button" aria-pressed={addr.pick === "op"} onClick={() => toggle("op")}>
                <span className="sc-say">{op.player} has the Operator<small>one in {op.withOne[0]} of {op.withOne[1]} rounds, last 3 matches</small></span>
                <Num n={op.before[0]} of={`of ${op.before[1]}`} />
                <ExpectNum x={op.expect} />
                {shown && (op.then && op.then[0] ? <Num n={op.then[0]} of={`of ${op.then[1]}`} k="is-real" /> : <None t="not bought" />)}
              </button>
              {phone && opOn && <OpStrip op={opOn} win={addr.win} shown={shown} map={page.map} onWin={(w) => set({ win: w })} spot={spots?.[`operator-spot${addr.win}`]?.nextMatch ?? null} />}
            </li>
          )}
          {rows.map((f, i) => (
            <li key={`${f.player}-${f.ability}`}>
              <button type="button" aria-pressed={addr.pick === i} onClick={() => toggle(i)}>
                <span className="sc-say">{sentence(f)}<small>{whenLine(f)}</small></span>
                <Num n={f.before[0]} of={`of ${f.before[1]}`} />
                <ExpectNum x={f.expect} />
                {shown && (f.then && f.then[0] ? <Num n={f.then[0]} of={`of ${f.then[1]}`} k="is-real" /> : <None t="not used" />)}
              </button>
              {phone && addr.pick === i && <Strip f={f} shown={shown} opponent={page.opponent} date={page.date} />}
            </li>
          ))}
          {!rows.length && (
            <li className="sc-none">
              No spot repeats often enough to plan around.
              {/* inside a span: the rows' own buttons are the li's direct children */}
              {other && <span>{" "}<button type="button" className="sc-other" onClick={() => set({ half: other.half, pick: null })}>{other.words}</button></span>}
            </li>
          )}
        </ol>

        {half === "attacker" && (gc
          ? (
            <div className="sc-site">
              <p><b>Which site?</b> That's in the setup, not the team. <a href="?repeats">Players repeat. Plans don't.</a></p>
            </div>
          ) : (
            <div className="sc-site">
              <p><b>Which site?</b> That's in the setup, not the team. The numbers on the table: how often a site that was quiet at 1:20 got planted anyway.</p>
              <p className="sc-links"><a href={`?quiet=${page.map}-A`}>Quiet sites, {mapTitle(page.map)}</a>{page.team.id !== index.focus && !DEMO && <a href={`?library=stay&cell=${cellKey(page.team.full, page.map)}`}>{page.team.name} on {mapTitle(page.map)}, in the library</a>}</p>
            </div>
          ))}

        <div className="sc-foot">
          {left && <p>{left}</p>}
          <div className="sc-act">
            {n
              ? <a className="tb-btn is-primary sc-go" href={`?find=${key}`}>Rehearse {n === 1 ? "it" : `these ${n}`}</a>
              : !gc && <a className="tb-btn is-primary sc-go" href={`?quiet=${page.map}-A`}>Quiet sites, {mapTitle(page.map)}</a>}
            {!all && <button type="button" className="tb-btn" aria-pressed={shown} onClick={() => set({ shown: !shown })}>{shown ? "Back to the night before" : "Show what happened"}</button>}
          </div>
        </div>
      </aside>

      {strip && <section ref={stripRef} className={`tb-panel sc-strip${opOn ? " sc-op" : pick ? "" : " sc-over"}`} aria-label="Detail">{strip}</section>}
      <p className="sr-only" aria-live="polite">{pick ? `${stripTitle(pick)}: ${pick.before[0]} of ${pick.before[1]} rounds before, expect ${tenths(pick.expect) ?? "too early"} in 10.` : ""}</p>
    </div>
  );
}

/** A picker's words; the arrow after them stays on the line of the last word. */
function Words({ t }: { t: string }) {
  const i = t.lastIndexOf(" ");
  return <span>{i < 0 ? "" : t.slice(0, i + 1)}<span className="sc-tail">{t.slice(i + 1)}</span></span>;
}

function Num({ n, of, k }: { n: number | string; of: string; k?: string }) {
  return <span className={`sc-num ${k ?? ""}`}><b>{n}</b>{of}</span>;
}
const None = ({ t }: { t: string }) => <span className="sc-num is-none">{t}</span>;
function ExpectNum({ x }: { x: number | null }) {
  const t = tenths(x);
  return t === null ? <None t="too early" /> : <Num n={t} of="in 10" k="is-expect" />;
}

/** The likely five, or who played: a different player or agent is orange. */
function Five({ page, shown }: { page: Page; shown: boolean }) {
  return (
    <ul className="sc-five" aria-label={shown ? "Who played" : "Likely five, with the agents they used the last time on this map"}>
      <li aria-hidden="true">{shown ? "Who" : "Likely"}<small>{shown ? "played" : "five"}</small></li>
      {fiveMarks(page, shown).map((x) => (
        <li key={x.player} className={x.mark === "new" ? "is-new" : x.mark === "agent" ? "is-real" : ""}>{x.player}<small>{x.agent === null ? "not seen" : x.agent === "?" ? "?" : agentName(x.agent)}</small></li>
      ))}
    </ul>
  );
}

/** One block per round, match by match; the night itself dashed until it is shown. */
function Strip({ f, shown, opponent, date }: { f: Finding; shown: boolean; opponent: string | null; date: string | null }) {
  const e = tenths(f.expect);
  const night = f.by.find((b) => b.match);
  const groups = f.by.filter((b) => !b.match);
  return (
    <div className="sc-detail">
      <p><b>{stripTitle(f)}</b> {f.others[1] >= 15 ? <>Other players use this spot in {f.others[0]} of {f.others[1]} rounds.</> : null}</p>
      <ol>
        {groups.map((b) => (
          <li key={b.series} style={{ flexGrow: b.rounds.length }}>
            <span>{b.rounds.map((h, i) => <i key={i} className={h ? "on" : ""} />)}</span>
            <strong>{b.opp}<small>{shortDate(b.date)}, {b.rounds.filter(Boolean).length} of {b.rounds.length}</small>{b.with && <small className="sc-with">with {b.with}</small>}</strong>
          </li>
        ))}
        {f.then && (shown
          ? night
            ? <li className="is-match" style={{ flexGrow: night.rounds.length }}><span>{night.rounds.map((h, i) => <i key={i} className={h ? "on" : ""} />)}</span><strong>{opponent}<small>{shortDate(night.date)}, {night.rounds.filter(Boolean).length} of {night.rounds.length}</small></strong></li>
            : <li className="is-match"><strong>{opponent}<small>{date ? `${shortDate(date)}, ` : ""}not used</small></strong></li>
          : <li className="is-open" style={{ flexGrow: 10 }}><span>{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < (e ?? 0) ? "on" : ""} />)}</span><strong>{opponent}<small>{date ? `${shortDate(date)}, ` : ""}{e === null ? "too early" : `expect ${e} in 10`}</small></strong></li>)}
      </ol>
    </div>
  );
}

function OpStrip({ op, win, shown, map, onWin, spot }: { op: NonNullable<Page["operator"]>; win: 0 | 1; shown: boolean; map: string; onWin: (w: 0 | 1) => void; spot: [number, number] | null }) {
  return (
    <div className="sc-opd">
      <nav aria-label="Part of the round">
        {(["First 20 seconds", "20 to 40 seconds"] as const).map((t, i) => (
          <button key={t} type="button" aria-pressed={win === i} onClick={() => onWin(i as 0 | 1)}>
            {t}<small>{bySide(op.spots[i].filter((p) => shown || !p.match)).map(([k, v]) => `${k} ${v}`).join("   ")}</small>
          </button>
        ))}
      </nav>
      <p><b>Plan for {op.player}, not for the angle.</b> {operatorWords(op.spots[win], map)}{spot ? ` Across the season, a player's usual Operator spot came back in only ${spot[0]} of ${spot[1]} rounds.` : ""}</p>
    </div>
  );
}

function Honesty({ index }: { index: ScoutIndex }) {
  const h = index.honesty;
  const top = Math.max(h.said, h.cameBack, h.plain);
  return (
    <>
      <p className="sc-one"><b>One chip, one real round.</b><br />A stack stands where the player stood, not where the ability landed.</p>
      <div className="sc-trust">
        <p><b>Can you trust "Expect"?</b> All {index.pages} nights like this one, in rounds. <a href="?repeats">Players repeat. Plans don't.</a></p>
        <ul>
          {([["Expect said", h.said, ""], ["It came back", h.cameBack, "is-real"], ["Plain percentages said", h.plain, "is-dim"]] as const).map(([t, v, k]) => (
            <li key={t} className={k}><span>{t}</span><i style={{ width: `${(v / top) * 100}%` }} /><em>{v.toLocaleString("en-US")}</em></li>
          ))}
        </ul>
      </div>
    </>
  );
}

// ── the table ───────────────────────────────────────────────────────────────

type Placed = { key: string; f: Finding | null; x: number; y: number; n: number; m: number; main: boolean };
type Tag = { x: number; y: number; anchor: "start" | "middle" | "end"; top: number; lx: number; ly: number; line: boolean };

const NUM_FONT = (phone: boolean) => `600 ${phone ? 24 : 34}px "IBM Plex Sans Condensed"`;
const SUB_FONT = (phone: boolean) => `500 ${phone ? 13 : 17}px "IBM Plex Sans Condensed"`;
const NAME_FONT = (phone: boolean) => `500 ${phone ? 12 : 15}px "IBM Plex Sans Condensed"`;

function Table({ map, page, half, rows, pick, op, win, shown, phone, w, h, left, strip, quiet }: {
  map: MapData; page: Page; half: Half; rows: Finding[]; pick: Finding | null; op: Page["operator"]; win: 0 | 1; shown: boolean; phone: boolean;
  w: number; h: number; left: number; strip: number; quiet: QuietIndex | null;
}) {
  const top = phone ? 76 : 58; // room above the floor for the labels
  const cam = useMemo<Cam>(() => {
    const box = pad(floorBox(map), 0.004);
    if (phone) return fit(box, { x: 6, y: top, w: w - 12, h: h - top - 8 }, 38, 1800, liftOf(map));
    // between the panel and the right edge, below the navigation and above the strip: none of the floor goes under it
    // the tilted block's base hangs below its floor (pipeline/floor.mjs): fit that too, so none of it reaches the strip
    return fit({ ...box, y1: box.y1 + 0.03 }, { x: left, y: top, w: w - left - 16, h: h - top - strip - 20 - 36 }, TILT, 1800, liftOf(map));
  }, [map, phone, w, h, left, strip, top]);
  const c = Math.cos((cam.tilt * Math.PI) / 180);
  const at = (p: XY) => project(cam, p[0], p[1]);
  const r = phone ? 8 : Math.max(10, Math.min(15, cam.K * 0.0165));
  const sites = map.sites.filter((s) => ["A", "B", "C"].includes(s.super));

  // what stands on the table: every finding's main stack, or one finding's every stack, or the Operator's spots
  const most = Math.max(8, ...page.findings.map((f) => f.before[0] + (f.then?.[0] ?? 0)));
  const th = phone ? Math.min(3, 70 / most) : Math.min(5.2, (h < 800 ? 104 : 150) / most);
  const placed: Placed[] = useMemo(() => {
    const list: Placed[] = pick
      ? pick.stacks.map((k, i) => ({ key: `s${i}`, f: pick, ...xy(k.at), n: k.before, m: shown ? k.after : 0, main: k.main }))
      : op ? [] : rows.map((f) => ({ key: `${f.player}-${f.ability}`, f, ...xy(f.at), n: f.before[0], m: shown ? f.then?.[0] ?? 0 : 0, main: true }));
    const keep = list.filter((k) => k.n + k.m > 0);
    const xs = slideApart(keep.map((k) => ({ x: k.x, y: k.y, n: k.n + k.m })), r, th, c, 4, 3, 1);
    return keep.map((k, i) => ({ ...k, x: xs[i] }));
    function xy(p: XY) { const [x, y] = at(p); return { x, y }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, op, rows, shown, cam, r, th, c]);

  // a stack in front of a site letter steps back, never the letter (the letter is how a player finds the place)
  const covering = new Set(placed.filter((k) => sites.some((st) => {
    const [x, y] = at(st.letter ?? st.at), g = cam.K * 0.045;
    return k.x + r > x - g && k.x - r < x + g && k.y + r * c > y - g * 1.1 && k.y - (k.n + k.m) * th - r * c < y + g * 0.9;
  })).map((k) => k.key));
  const asStack = (k: Placed) => ({ key: k.key, x: k.x, y: k.y, chips: [...Array(k.n)].map((_, i) => ({ key: `${k.key}b${i}`, at: [0, 0] as XY, real: false, order: 0 })).concat([...Array(k.m)].map((_, i) => ({ key: `${k.key}a${i}`, at: [0, 0] as XY, real: true, order: i }))) });

  const opChips = op ? [...op.spots[win]].filter((p) => shown || !p.match).map((p, i) => { const [x, y] = at(p.at); return { key: `o${i}`, x, y, chips: [{ key: `o${i}`, at: p.at, real: p.match, order: 0 }] }; }) : [];

  // labels: measured, never touching a stack, a site letter or each other; higher, with a longer line, when nothing is free
  const tags = useMemo(() => {
    const mains = placed.filter((k) => k.main && k.f);
    const solid: Rect2[] = [
      ...placed.map((k) => ({ x0: k.x - r - 3, x1: k.x + r + 3, y0: k.y - (k.n + k.m) * th - r * c - 3, y1: k.y + r * c + 2 })),
      ...sites.map((s) => { const [x, y] = at(s.letter ?? s.at); const g = cam.K * 0.045; return { x0: x - g, x1: x + g, y0: y - g * 1.1, y1: y + g * 0.9 }; }),
    ];
    if (half === "attacker" && !pick) for (const s of sites) { const [x, y] = at([(s.letter ?? s.at)[0], (s.letter ?? s.at)[1] + 0.072]); solid.push({ x0: x - 46, x1: x + 46, y0: y - 18, y1: y + 6 }); }
    const bounds = { x0: phone ? 2 : left, x1: w - 6, y0: phone ? 2 : 52, y1: h - 4 };
    const taken: Rect2[] = [], lines: [number, number, number, number][] = [];
    // a leader line through a label reads as pointing at it: sample along the line
    const crosses = ([x1, y1, x2, y2]: [number, number, number, number], b: Rect2) => {
      for (let t = 0.08; t <= 0.92; t += 0.06) { const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) return true; }
      return false;
    };
    const out = new Map<string, Tag>();
    const order = [...mains].sort((a, b) => (b.n + b.m) - (a.n + a.m));
    for (const k of order) {
      const t = tagText(k.f!, shown);
      const wNum = textW(t.num, NUM_FONT(phone)) + textW(t.sub, SUB_FONT(phone));
      const W = Math.max(wNum, textW(t.name, NAME_FONT(phone))) + 4;
      const H = phone ? 34 : 48;
      const stackTop = k.y - (k.n + k.m) * th - r * c;
      const gap = r + (phone ? 8 : 12);
      let best: { tag: Tag; box: Rect2; cost: number } | null = null;
      for (let lift = 0; lift < 7 && !(best && best.cost === 0); lift++) {
        const base = stackTop + 4 - lift * (phone ? 26 : 38);
        const cands: [Tag["anchor"], number, number, boolean?][] = [["start", k.x + gap, base], ["end", k.x - gap, base], ["middle", k.x, stackTop - 14 - lift * (phone ? 26 : 38)]];
        // beside the base; or under it, where it reads without a line
        const under = k.y + r * c + H + 8;
        if (lift === 0) cands.push(["start", k.x + gap, k.y + H * 0.6], ["end", k.x - gap, k.y + H * 0.6], ["middle", k.x, under, true], ["start", k.x - r, under, true], ["end", k.x + r, under, true]);
        for (const [anchor, x, y, below] of cands) {
          const x0 = anchor === "start" ? x : anchor === "end" ? x - W : x - W / 2;
          const box = { x0, x1: x0 + W, y0: y - H, y1: y + 5 };
          const inside = box.x0 >= bounds.x0 && box.x1 <= bounds.x1 && box.y0 >= bounds.y0 && box.y1 <= bounds.y1;
          const lx = anchor === "start" ? x - 4 : anchor === "end" ? x + 4 : x, ly = anchor === "middle" ? y + 4 : y - (phone ? 14 : 18);
          const line = !below && (anchor !== "middle" || lift > 0), seg: [number, number, number, number] = [k.x, stackTop + 2, lx, ly];
          const cost = (inside ? 0 : 1e6) + [...solid, ...taken].filter((q) => overlaps(box, q)).length * 100 + lift
            + (line ? taken.filter((q) => crosses(seg, q)).length * 100 : 0) + lines.filter((l) => crosses(l, box)).length * 100;
          if (!best || cost < best.cost) best = { tag: { x, y, anchor, top: stackTop, lx, ly, line }, box, cost };
          if (cost === lift && inside) break;
        }
      }
      if (best) { taken.push(best.box); out.set(k.key, best.tag); if (best.tag.line) lines.push([k.x, best.tag.top + 2, best.tag.lx, best.tag.ly]); }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, shown, phone, w, h, left, half, pick, cam]);

  // the direction they faced at the favourite spot (src/scout/wedge.ts)
  const wedge = pick ? wedgeFor(pick, at) : null;

  const qt = quiet?.table[page.map];
  return (
    <>
      <div className="tb-floor" style={tiltStyle(cam)}>
        <Ground map={map} cam={cam} />
        {sites.map((s) => { const p = s.letter ?? s.at; return <span key={s.super} className="tb-site sc-letter" style={{ left: cam.ox + p[0] * cam.K, top: cam.oy + standY(cam, p[0], p[1]) * cam.K, fontSize: cam.K * 0.085 }}>{s.super}</span>; })}
      </div>
      <svg className="tb-overlay" width={w} height={h}>
        <defs>{wedge && <radialGradient id="sc-beam" gradientUnits="userSpaceOnUse" cx={wedge.x} cy={wedge.y} r={wedge.R}><stop offset="0" stopColor="#f4f3ef" stopOpacity=".6" /><stop offset="1" stopColor="#f4f3ef" stopOpacity="0" /></radialGradient>}</defs>
        {wedge && <polygon fill="url(#sc-beam)" points={wedge.pts} />}
        {half === "attacker" && !pick && qt && sites.map((s) => {
          const v = qt[s.super as "A"]?.["1:20"];
          if (!v) return null;
          const p = s.letter ?? s.at;
          const [x, y] = at([p[0], p[1] + 0.072]);
          return <text key={s.super} className="sc-quiet" x={x} y={y}>{v[0]}<tspan> of {v[1]}</tspan></text>;
        })}
        {opChips.length > 0 && <ChipStacks stacks={opChips} r={r} th={phone ? 4 : 6} c={c} stagger={false} count={false} />}
        <ChipStacks stacks={placed.filter((k) => !covering.has(k.key)).map(asStack)} r={r} th={th} c={c} stagger={shown} count={false} stepMs={40} />
        {covering.size > 0 && (
          <g className="sc-behind"><ChipStacks stacks={placed.filter((k) => covering.has(k.key)).map(asStack)} r={r} th={th} c={c} stagger={shown} count={false} stepMs={40} /></g>
        )}
        {placed.filter((k) => k.main && k.f && tags.has(k.key)).map((k) => {
          const t = tags.get(k.key)!;
          const words = tagText(k.f!, shown);
          return (
            <g key={k.key} className="sc-tag" textAnchor={t.anchor}>
              {t.line && <line x1={k.x} y1={t.top + 2} x2={t.lx} y2={t.ly} />}
              <text x={t.x} y={t.y - (phone ? 15 : 20)} className={`n${shown ? " real" : ""}`}>{words.num}<tspan>{words.sub}</tspan></text>
              <text x={t.x} y={t.y}>{words.name}</text>
            </g>
          );
        })}
      </svg>
    </>
  );
}

function tagText(f: Finding, shown: boolean) {
  const e = tenths(f.expect);
  if (shown) return f.then && f.then[0] ? { num: String(f.then[0]), sub: ` of ${f.then[1]}`, name: label(f) } : { num: "–", sub: " not used", name: label(f) };
  return { num: e === null ? "?" : String(e), sub: e === null ? " too early" : " in 10", name: label(f) };
}

