// The library (internal/design/library*.png): every drill as one tick, by opponent and map.
// Pick a cell and rehearse it. Arrow keys move between cells, Enter rehearses.

import type { DemoInfo } from "../demo";
import { useEffect, useMemo, useRef, useState } from "react";
import { Nav } from "../nav";
import { isStayRecord, loadRecords, type AnyRecord, type IndexEntry, type SessionInfo } from "../session";
import { mapTitle } from "../quiet/data";
import { buildLibrary, cellKey, cellWords, findCell, firstCell, rehearseTarget, step, type Library as Lib, type Tab } from "./data";
import { RIOT_LEGAL } from "../legal";
import "../table/table.css";
import "./library.css";

const FOCUS = "Cloud9";
const PHONE_MAX = 760;

interface Props { entries: IndexEntry[]; sessions: SessionInfo[]; demo?: DemoInfo }

/** ?library=stay&cell=g2-esports.ascent&only=1 */
function readAddress() {
  const q = new URLSearchParams(window.location.search);
  return { tab: (q.get("library") === "stay" ? "stay" : "call") as Tab, cell: q.get("cell"), only: q.get("only") === "1" };
}

export function Library({ entries, sessions, demo }: Props) {
  const start = useMemo(readAddress, []);
  const [tab, setTab] = useState<Tab>(start.tab);
  const [only, setOnly] = useState(start.only);
  const [phone, setPhone] = useState(() => window.innerWidth < PHONE_MAX);
  useEffect(() => {
    const on = () => setPhone(window.innerWidth < PHONE_MAX);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  // what was played in this tab: every session's records
  const played = useMemo(() => {
    const m = new Map<string, AnyRecord>();
    for (const s of sessions) for (const r of loadRecords(s.id)) m.set(r.drill, r);
    return m;
  }, [sessions]);
  const counts = useMemo(() => ({ call: buildLibrary(entries, "call", FOCUS).total, stay: buildLibrary(entries, "stay", FOCUS).total }), [entries]);
  const lib = useMemo(() => buildLibrary(entries, tab, FOCUS, only), [entries, tab, only]);

  const [sel, setSel] = useState<{ r: number; c: number } | null>(null);
  const [key, setKey] = useState<string | null>(start.cell);
  // the selection follows its address across tabs and the filter; else the first cell there is
  useEffect(() => {
    const at = findCell(lib, key);
    if (at) return setSel(at);
    setSel(firstCell(lib, FOCUS));
  }, [lib, key]);
  const row = sel ? lib.rows[sel.r] : undefined;
  const map = sel ? lib.maps[sel.c] : undefined;
  const cell = row && map ? row.cells[map] ?? [] : [];

  // every screen has an address
  useEffect(() => {
    const q = new URLSearchParams({ library: tab });
    if (row && map) q.set("cell", cellKey(row.team, map));
    if (only) q.set("only", "1");
    window.history.replaceState(null, "", `?${q}`);
  }, [tab, only, row, map]);

  const pick = (r: number, c: number) => { setSel({ r, c }); setKey(cellKey(lib.rows[r].team, lib.maps[c])); };
  const target = rehearseTarget(cell, (id) => played.has(id), sessions);
  const rehearse = () => { if (target) window.location.search = `?session=${target}`; };

  // arrow keys move between cells, Enter rehearses
  const grid = useRef<HTMLDivElement>(null);
  // on arrival the picked cell takes the focus, so the arrow keys start from it
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || !sel || phone) return;
    focused.current = true;
    grid.current?.querySelector<HTMLButtonElement>(`[data-cell="${sel.r}-${sel.c}"]`)?.focus({ preventScroll: true });
  }, [sel, phone]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!sel || e.altKey || e.metaKey || e.ctrlKey) return;
      const t = e.target as HTMLElement;
      if (e.key.startsWith("Arrow") && !phone) {
        if (t.closest("nav")) return;
        e.preventDefault();
        const at = step(lib, sel, e.key);
        pick(at.r, at.c);
        grid.current?.querySelector<HTMLButtonElement>(`[data-cell="${at.r}-${at.c}"]`)?.focus({ preventScroll: false });
      } else if (e.key === "Enter" && !t.closest("button:not([data-cell]), a")) {
        e.preventDefault();
        rehearse();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, lib, phone, target]);

  const tick = (x: IndexEntry) => {
    const r = played.get(x.id);
    const c9 = x.defend === FOCUS ? " c9" : "";
    // played: full strength; in call the site a wrong call is an outline. Stay or leave has no wrong.
    const state = !r ? "" : !isStayRecord(r) && !r.right ? " off" : " on";
    return <i key={x.id} className={`${c9}${state}`} />;
  };
  const words = row && map ? cellWords(row, map, mapTitle) : null;
  const title = `${lib.total.toLocaleString("en-US")} rounds. Pick an opponent.`;
  const nav = (
    <nav aria-label="Drill">
      {(["call", "stay"] as const).map((t) => (
        <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
          {t === "call" ? "Call the site" : "Stay or leave"} <small>{counts[t].toLocaleString("en-US")}</small>
        </button>
      ))}
    </nav>
  );
  // the demo says what it holds, and how big the full library is
  const note = demo && (
    <p className="lb-demo">This demo has the {demo.focus} rounds {demo.focusName} defended, plus our opening match. The full library has {demo.full.drills.toLocaleString("en-US")}, and runs with the official data.</p>
  );
  const legend = (
    <>{note}<p className="lb-legend">
      Every tick is a real round. <b>Blue: {FOCUS} was defending.</b>{" "}
      {(only || lib.focus < lib.total) && <button type="button" aria-pressed={only} onClick={() => setOnly(!only)}>{only ? "Show every round" : `Show only those ${lib.focus}`}</button>}
    </p></>
  );
  const foot = (
    <footer className="lb-foot">
      {!phone && <p className="lb-legal">{RIOT_LEGAL}</p>}
      {words && <p><b>{words.what}</b> {words.count}</p>}
      <button type="button" className="tb-key lb-go" onClick={rehearse} disabled={!target}>Rehearse</button>
    </footer>
  );

  if (phone) return <PhoneLibrary lib={lib} title={title} nav={nav} legend={legend} foot={foot} sel={sel} pick={pick} tick={tick} />;

  return (
    <div className={`tb lb${tab === "stay" ? " is-stay" : ""}`} data-ready="1">
      <Nav here="library" />
      <header>
        <div>
          <h1>{title}</h1>
          {legend}
        </div>
        {nav}
      </header>
      <div className="lb-scroll" ref={grid}>
        <table>
          <thead><tr><th scope="col"><span className="sr-only">Attacking team</span></th>{lib.maps.map((m) => <th key={m} scope="col">{mapTitle(m)}</th>)}</tr></thead>
          <tbody>
            {lib.rows.map((rw, r) => (
              <tr key={rw.team}>
                <th scope="row">{rw.name}<small>{rw.n}</small></th>
                {lib.maps.map((m, c) => {
                  const v = rw.cells[m];
                  const on = sel?.r === r && sel?.c === c;
                  return (
                    <td key={m}>
                      {v && (
                        <button type="button" data-cell={`${r}-${c}`} aria-pressed={on} tabIndex={on ? 0 : -1}
                          aria-label={`${rw.name} on ${mapTitle(m)}: ${v.length} rounds, ${v.filter((x) => played.has(x.id)).length} played`}
                          onClick={() => pick(r, c)} onDoubleClick={rehearse}>
                          {v.map(tick)}
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foot}
    </div>
  );
}

/** On a phone: a list of opponents; one opens to show its maps. Rehearse stays at the bottom. */
function PhoneLibrary({ lib, title, nav, legend, foot, sel, pick, tick }: {
  lib: Lib; title: string; nav: React.ReactNode; legend: React.ReactNode; foot: React.ReactNode;
  sel: { r: number; c: number } | null; pick: (r: number, c: number) => void; tick: (x: IndexEntry) => React.ReactNode;
}) {
  const [open, setOpen] = useState<number | null>(sel?.r ?? 0);
  useEffect(() => { if (sel) setOpen(sel.r); }, [sel?.r]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`tb lb is-phone${lib.tab === "stay" ? " is-stay" : ""}`} data-ready="1">
      <Nav here="library" />
      <h1>{title}</h1>
      {nav}
      {legend}
      <ul>
        {lib.rows.map((rw, r) => (
          <li key={rw.team}>
            <button type="button" className="lb-team" aria-expanded={open === r} onClick={() => setOpen(open === r ? null : r)}>
              <span>{rw.name}</span><small>{rw.n}</small>
            </button>
            {open === r && (
              <ul>
                {lib.maps.map((m, c) => rw.cells[m] && (
                  <li key={m}>
                    <button type="button" className="lb-map" aria-pressed={sel?.r === r && sel?.c === c} onClick={() => pick(r, c)}>
                      <span>{mapTitle(m)}</span><em>{rw.cells[m].map(tick)}</em>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <p className="lb-legal">{RIOT_LEGAL}</p>
      {foot}
    </div>
  );
}
