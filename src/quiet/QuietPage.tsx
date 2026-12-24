import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Nav } from "../nav";
import { loadRecords, type SessionInfo } from "../session";
import type { MapData, Site } from "../types";
import { fit, pad, project, tiltStyle, type Cam } from "../table/camera";
import { LitFloor } from "../table/LitFloor";
import { floorBox, textW, useSize } from "../table/measure";
import { liftOf } from "../table/slab";
import { standY } from "../table/camera";
import { DEMO } from "../demo";
import { NotHere } from "../NotHere";
import { Shell } from "../Shell";
import { isQuiet, loadQuiet, loadQuietRows, mapTitle, type QuietIndex, type QuietRow } from "./data";
import "../table/table.css";
import "./quiet.css";

// Quiet sites, every map: when nobody attacks your site at the stop, how often did they
// plant it anyway? The table for all 11 maps, and one map lit with every round behind a cell.

const TILT = 40;
const SITES: Site[] = ["A", "B", "C"];
const PHONE = 760;
const MID_GROUPS = [
  ["Mid empty", (n: number) => n === 0],
  ["One or two in mid", (n: number) => n === 1 || n === 2],
  ["Three or more in mid", (n: number) => n >= 3],
] as const;

/** The colour of a cell: stronger the more often they planted anyway (white text stays readable, 5.9 to 1 at worst). */
export const cellAlpha = (share: number) => Math.min(0.62, 0.03 + 1.4 * share);

/** "?quiet=ascent-A" -> ["ascent", "A"], when that cell exists. */
export function parseQuiet(search: string, table: QuietIndex["table"]): [string, Site] {
  const v = new URLSearchParams(search).get("quiet") ?? "";
  const [m, s] = v.split("-");
  if (table[m]?.[s]) return [m, s as Site];
  const first = Object.keys(table).sort()[0];
  return [first, (Object.keys(table[first] ?? {}).sort()[0] ?? "A") as Site];
}

type Props = { sessions: SessionInfo[]; getMap: (name: string) => Promise<MapData> };

/** Whether ?quiet= names a map and site there is (an empty value is the first map, as the navigation links it). */
export function knownQuiet(search: string, table: QuietIndex["table"]): boolean {
  const v = new URLSearchParams(search).get("quiet") ?? "";
  const [m, s] = v.split("-");
  return v === "" || !!table[m]?.[s];
}

export function QuietPage({ sessions, getMap }: Props) {
  const [missing, setMissing] = useState(false);
  const [noData, setNoData] = useState(false);
  const [quiet, setQuiet] = useState<QuietIndex | null>(null);
  const [sel, setSel] = useState<[string, Site] | null>(null);
  const [clk, setClk] = useState("1:20");
  const [map, setMap] = useState<MapData | null>(null);
  const [rows, setRows] = useState<QuietRow[] | null>(null);

  useEffect(() => {
    loadQuiet().then((q) => {
      // the demo answers an address it doesn't hold with a page that says so (an empty ?quiet= is the first map)
      if (DEMO && !knownQuiet(window.location.search, q.table)) return setMissing(true);
      setQuiet(q); setSel(parseQuiet(window.location.search, q.table));
    }).catch(() => (DEMO ? setMissing(true) : setNoData(true)));
  }, []);
  const mapName = sel?.[0];
  useEffect(() => {
    if (!mapName) return;
    let live = true;
    setRows(null);
    Promise.all([getMap(mapName), loadQuietRows(mapName)]).then(([m, r]) => { if (live) { setMap(m); setRows(r.clocks[clk] ?? []); } }).catch(() => {});
    return () => { live = false; };
  }, [mapName, clk, getMap]);

  const pick = (m: string, s: Site) => {
    setSel([m, s]);
    window.history.replaceState(null, "", `?quiet=${m}-${s}`);
  };
  // Esc leads back
  const back = () => {
    if (document.referrer.startsWith(window.location.origin) && window.history.length > 1) window.history.back();
    else window.location.href = "/";
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") back(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [ref, size] = useSize<HTMLDivElement>();
  const stripRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const phone = size.w > 0 && size.w < PHONE;
  // where the left panel ends and how tall the bottom strip is: the floor fits between them
  const [frame, setFrame] = useState({ left: 440, strip: 130 });
  useLayoutEffect(() => {
    const measure = () => setFrame({
      left: (panelRef.current?.getBoundingClientRect().right ?? 420) + 20,
      strip: stripRef.current?.getBoundingClientRect().height ?? 130,
    });
    measure();
    const ro = new ResizeObserver(measure);
    if (panelRef.current) ro.observe(panelRef.current);
    if (stripRef.current) ro.observe(stripRef.current);
    return () => ro.disconnect();
  }, [quiet, sel]);
  const cam = useMemo<Cam | null>(() => {
    if (!map || !size.w) return null;
    const box = pad(floorBox(map), 0.004);
    if (phone) return fit(box, { x: 8, y: 40, w: size.w - 16, h: size.h - 48 }, TILT, 1700, liftOf(map));
    // between the left panel and the right edge, above the bottom strip (none of the floor slides under it)
    return fit(box, { x: frame.left, y: 30, w: size.w - frame.left - 20, h: size.h - frame.strip - 20 - 30 - 24 }, TILT, 1700, liftOf(map));
  }, [map, size, phone, frame]);

  // the map box is there from the first frame: its size is watched from mount
  // the same element before and after loading (and the same key), so useSize keeps measuring it
  if (missing) return <NotHere />;
  // the full app without the match data says what to run, as every other page does
  if (noData) return <Shell><p className="state state-error" role="alert">No quiet sites data found. Run <code>npm run data</code>, then reload.</p></Shell>;
  if (!quiet || !sel) return <div className="tb qs" data-ready="0"><Nav here="quiet" /><div key="stage" className="qs-stage"><div className="qs-map" ref={ref} /></div></div>;
  const [m, site] = sel;
  const table = quiet.table;
  const clocks = quiet.clocks;
  const columns = SITES.filter((s) => Object.values(table).some((S) => S[s]));
  const best = (name: string) => Math.max(...Object.values(table[name]).map((c) => (c?.[clk] ? c[clk][0] / c[clk][1] : 0)));
  const order = Object.keys(table).sort((a, b) => best(b) - best(a) || a.localeCompare(b));
  const cell = table[m]?.[site]?.[clk];
  const quietRows = (rows ?? []).filter((r) => isQuiet(r, site));
  const hits = quietRows.filter((r) => r.site === site);
  // Bind, Fracture and Lotus have no mid in the data
  const hasMid = Object.keys(quiet.byMid).some((k) => k.startsWith(`${m} `));
  const groups = hasMid
    ? MID_GROUPS.map(([label, f]) => ({ label, rows: quietRows.filter((r) => f(r.c.Mid ?? 0)) }))
    : [{ label: "Every quiet round", rows: quietRows }];
  const rehearse = sessions.find((s) => s.map === m && s.drills.some((id) => !loadRecords(s.id).some((r) => r.drill === id)))
    ?? sessions.find((s) => s.map === m);
  const letter = map?.sites.find((x) => x.super === site);

  return (
    <div className="tb qs" data-ready={cam && rows ? "1" : "0"}>
      <Nav here="quiet" />
      <div key="stage" className="qs-stage">
        <div className="qs-map" ref={ref} aria-hidden={!cam}>
          {cam && map && (
            <>
              <div className="tb-floor" style={tiltStyle(cam)}>
                <LitFloor map={map} cam={cam} lit={[site]} half="Mid" dark={0.62} />
                {map.sites.filter((x) => SITES.includes(x.super as Site)).map((x) => {
                  const at = x.letter ?? x.at;
                  return <span key={x.super} className={`tb-site qs-letter${x.super === site ? " is-on" : ""}`} style={{ left: cam.ox + at[0] * cam.K, top: cam.oy + standY(cam, at[0], at[1]) * cam.K, fontSize: cam.K * 0.1 }}>{x.super}</span>;
                })}
              </div>
              <svg className="tb-overlay" width={size.w} height={size.h}>
                <QuietDots cam={cam} rows={quietRows} site={site} phone={phone} />
                {letter && cell && <BigNumber cam={cam} at={letter.letter ?? letter.at} n={hits.length} of={quietRows.length} site={site} phone={phone} minX={phone ? 0 : frame.left} width={size.w} />}
              </svg>
            </>
          )}
        </div>

        <aside ref={panelRef} className="tb-panel qs-left" aria-label="Quiet sites, every map">
          <div className="qs-top">
            <p className="qs-when">{quiet.caption}</p>
          </div>
          <h1>It's quiet. <br />Can you leave?</h1>
          <p className="qs-sub">Nobody attacking on your side. How often did they plant it anyway?</p>
          <nav className="qs-lens" aria-label="Time left on the round clock">
            {clocks.map((c) => <button key={c} type="button" aria-pressed={c === clk} onClick={() => setClk(c)}>{c}</button>)}
          </nav>
          <table>
            <caption className="sr-only">Share of quiet rounds where they planted that site anyway, at {clk}</caption>
            <thead><tr><th scope="col"><span className="sr-only">Map</span></th>{columns.map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead>
            <tbody>
              {order.map((name) => (
                <tr key={name}>
                  <th scope="row">{mapTitle(name)}</th>
                  {columns.map((s) => {
                    const v = table[name][s]?.[clk];
                    const p = v && v[1] ? v[0] / v[1] : 0;
                    return (
                      <td key={s}>
                        {v && (
                          <button type="button" aria-pressed={m === name && site === s} onClick={() => pick(name, s)}
                            aria-label={`${mapTitle(name)} ${s}: planted anyway in ${v[0]} of ${v[1]} quiet rounds`}
                            style={{ background: `rgb(255 106 61 / ${cellAlpha(p).toFixed(2)})` }}>
                            <b>{Math.round(100 * p)}%</b><i>{v[0]} of {v[1]}</i>
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="qs-foot">
            <p>Only rounds that ended in a plant. Quiet means nobody was there, not that nobody was heard.</p>
            {rehearse && <button type="button" className="qs-go" onClick={() => { window.location.href = `/?session=${rehearse.id}`; }}>Rehearse {mapTitle(m)}</button>}
          </div>
        </aside>

        <section ref={stripRef} className="tb-panel qs-why" aria-label="Who has mid">
          <p>One tick, one round. <b>{hasMid ? "Who has mid?" : "This map has no mid."}</b> <span className="is-hit">Orange: planted {site} anyway</span></p>
          <MidTicks groups={groups} site={site} phone={phone} />
        </section>
      </div>
      <p className="sr-only" aria-live="polite">{cell ? `${mapTitle(m)} ${site} at ${clk}: planted anyway in ${hits.length} of ${quietRows.length} quiet rounds.` : ""}</p>
    </div>
  );
}

/** Pixels between two groups, and the least room a tick and its gap may take. */
const GROUP_GAP = 26, TICK_MIN = 4;

/**
 * One tick per quiet round. Every tick is the same width in every group, so a longer row
 * is always more rounds; when a map has too many for one row (Lotus B: 504), all groups
 * wrap to the same number of rows.
 */
function MidTicks({ groups, site, phone }: { groups: { label: string; rows: QuietRow[] }[]; site: string; phone: boolean }) {
  const [ref, s] = useSize<HTMLOListElement>();
  const n = groups.map((g) => g.rows.length);
  const room = Math.max(1, phone ? s.w : s.w - GROUP_GAP * (groups.length - 1));
  const across = Math.max(1, phone ? Math.max(...n) : n.reduce((a, b) => a + b, 0));
  const rows = Math.max(1, Math.ceil((across * TICK_MIN) / room));
  // each group may end on a part-filled column, so leave one column a group
  const step = Math.min(12, room / (Math.ceil(across / rows) + (rows > 1 ? groups.length : 0)));
  const gap = step > 5.5 ? 2 : 1;
  const style = { gridTemplateRows: `repeat(${rows}, ${rows === 1 ? (phone ? 14 : 26) : rows > 4 ? 6 : 9}px)`, gridAutoColumns: `${step - gap}px`, gap: `${rows > 4 ? 1 : 2}px ${gap}px` };
  return (
    <ol ref={ref}>
      {s.w > 0 && groups.map((g) => (
        <li key={g.label}>
          <span className="qs-ticks" style={style} aria-hidden="true">{[...g.rows].sort((a, b) => Number(b.site === site) - Number(a.site === site)).map((r, i) => <i key={i} className={r.site === site ? "is-hit" : ""} />)}</span>
          <span className="qs-group">{g.label}<small className="num">{g.rows.filter((r) => r.site === site).length} of {g.rows.length}</small></span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Every attacker in every round where the site was quiet: ivory, or orange when they
 * planted it anyway (drawn last, on top). The one place that draws these dots.
 */
export function QuietDots({ cam, rows, site, phone }: { cam: Cam; rows: QuietRow[]; site: string; phone: boolean }) {
  const dots = (rs: QuietRow[], r: number) => rs.flatMap((q, i) => q.P.map((p, j) => { const [x, y] = project(cam, p[0], p[1]); return <circle key={`${i}-${j}`} cx={x} cy={y} r={r} />; }));
  return (
    <>
      <g className="qs-dots">{dots(rows.filter((r) => r.site !== site), phone ? 1.9 : 3.4)}</g>
      <g className="qs-dots is-hit">{dots(rows.filter((r) => r.site === site), phone ? 2.8 : 4.6)}</g>
    </>
  );
}

/** "41 of 136 planted A anyway", above the site's letter, kept inside the map area. */
function BigNumber({ cam, at, n, of, site, phone, minX, width }: {
  cam: Cam; at: [number, number]; n: number; of: number; site: string; phone: boolean; minX: number; width: number;
}) {
  const [x0, y] = project(cam, at[0], at[1]);
  const half = phone ? 70 : 100; // about half the label's width
  const x = Math.max(minX + half + 8, Math.min(width - half - 8, x0));
  const lift = cam.K * 0.1 * 0.6 + (phone ? 26 : 40); // clear of the letter (10% of the map wide)
  // a dark plate behind it, measured: the model's floor is bright in places
  const big = phone ? 28 : 42, sub = phone ? 15 : 20, small = phone ? 13 : 16, font = '"IBM Plex Sans Condensed"';
  const w = Math.max(textW(String(n), `600 ${big}px ${font}`) + textW(` of ${of}`, `500 ${sub}px ${font}`), textW(`planted ${site} anyway`, `500 ${small}px ${font}`)) + (phone ? 20 : 28);
  const top = y - lift - (phone ? 18 : 26) - big * 0.86, bottom = y - lift + small * 0.42;
  return (
    <g className="qs-label">
      <rect className="qs-plate" x={x - w / 2} y={top - (phone ? 6 : 9)} width={w} height={bottom - top + (phone ? 12 : 16)} rx={4} />
      <text x={x} y={y - lift - (phone ? 18 : 26)} className="n">{n}<tspan> of {of}</tspan></text>
      <text x={x} y={y - lift}>planted {site} anyway</text>
    </g>
  );
}
