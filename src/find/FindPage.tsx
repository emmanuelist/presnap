import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapData } from "../types";
import { fit, pad, project, standY, tiltStyle, unproject, type Cam } from "../table/camera";
import { floorBox, textW, useSize } from "../table/measure";
import { floorMask, liftOf } from "../table/slab";
import { Ground } from "../table/Ground";
import { ChipStacks, type PlacedStack } from "../table/Chips";
import { agentName } from "../table/panels";
import { Nav } from "../nav";
import { expectWords, plural, sentence, WORDS, writeAddress, type Finding, type Page, type XY } from "../scout/data";
import { wedgeFor } from "../scout/wedge";
import { answerWords, askWords, endWords, loadGuesses, metres, offWords, questions, saveGuesses, SPOT_ON } from "./find";
import "../table/table.css";
import "../scout/scout.css";
import "./find.css";

const PHONE = 760;
const LAND_MS = 2200; // every real round is down inside this
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The nearest floor to a point: a tap off the floor moves there. */
function nearestFloor(map: MapData, p: XY): XY {
  const { n, keep } = floorMask(map);
  const i0 = Math.floor(p[0] * n), j0 = Math.floor(p[1] * n);
  const on = (i: number, j: number) => i >= 0 && j >= 0 && i < n && j < n && keep[j * n + i];
  if (on(i0, j0)) return p;
  let best: XY | null = null, bd = Infinity;
  for (let r = 1; r < n / 3 && !best; r++)
    for (let j = j0 - r; j <= j0 + r; j++)
      for (let i = i0 - r; i <= i0 + r; i++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || !on(i, j)) continue;
        const q: XY = [(i + 0.5) / n, (j + 0.5) / n], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d < bd) { bd = d; best = q; }
      }
  return best ?? p;
}

type Phase = "ask" | "answer" | "end";

export function FindPage({ pageKey, page, map }: { pageKey: string; page: Page; map: MapData }) {
  const qs = useMemo(() => questions(page.findings), [page]);
  const perUnit = map.ground?.perUnit ?? 0.000075;
  const [guesses, setGuesses] = useState<(XY | null)[]>(() => loadGuesses(pageKey, qs.length));
  const firstOpen = guesses.findIndex((g) => !g);
  // a rehearsal already played to the end opens on its summary
  const [phase, setPhase] = useState<Phase>(firstOpen < 0 && qs.length ? "end" : "ask");
  const [qi, setQi] = useState(Math.max(0, firstOpen));
  const [aim, setAim] = useState<XY | null>(null); // where the ring is asked to go; it shows on the nearest floor
  const [shown, setShown] = useState(0); // after the call: 1 chips landing, 2 the direction, 3 your distance
  const [ref, size] = useSize<HTMLDivElement>();
  const keyRef = useRef<HTMLButtonElement>(null);
  const phone = size.w > 0 && size.w < PHONE;
  const q: Finding | undefined = qs[qi];
  const ring = aim ? nearestFloor(map, aim) : null;

  const cam = useMemo<Cam | null>(() => {
    if (!size.w || !size.h) return null;
    const b = pad(floorBox(map), 0.004), box = { ...b, y1: b.y1 + 0.03 }; // the tilted base hangs below the floor
    if (phone) return fit(box, { x: 6, y: 34, w: size.w - 12, h: size.h - 40 }, 38, 1800, liftOf(map));
    const end = phase === "end";
    return fit(box, { x: end ? 492 : 60, y: 66, w: size.w - (end ? 508 : 120), h: size.h - (end ? 100 : 240) }, 44, 1800, liftOf(map));
  }, [map, size, phone, phase]);

  const call = useCallback(() => {
    if (phase !== "ask" || !ring) return;
    const next = guesses.map((g, i) => (i === qi ? ring : g));
    setGuesses(next);
    saveGuesses(pageKey, next);
    setPhase("answer");
  }, [phase, ring, guesses, qi, pageKey]);

  const onward = useCallback(() => {
    setAim(null);
    if (qi + 1 < qs.length) { setQi(qi + 1); setPhase("ask"); } else setPhase("end");
  }, [qi, qs.length]);

  const again = useCallback(() => {
    const none = qs.map(() => null);
    setGuesses(none); saveGuesses(pageKey, none);
    setAim(null); setQi(0); setPhase("ask");
  }, [qs, pageKey]);

  // after the call: the chips land one at a time, then the direction they faced, then your line
  const chipCount = q ? q.stacks.reduce((s, k) => s + k.before, 0) : 0;
  const step = Math.min(100, LAND_MS / Math.max(1, chipCount));
  useEffect(() => {
    if (phase !== "answer") { setShown(0); return; }
    if (reduced()) { setShown(3); return; }
    setShown(1);
    const land = chipCount * step + 320;
    const a = setTimeout(() => setShown(2), land), b = setTimeout(() => setShown(3), land + 380);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [phase, qi, chipCount, step]);
  useEffect(() => { if (phase === "answer" && shown === 3) keyRef.current?.focus(); }, [phase, shown]);

  // keys: arrows move the ring (1.5 m; with Shift, 6 m), Enter calls, then Enter goes on; R starts again at the end
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("a, input, select")) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (phase === "ask" && d) {
        e.preventDefault();
        const s = perUnit * 100 * (e.shiftKey ? 6 : 1.5);
        const b = floorBox(map);
        setAim((p) => {
          const from = p ?? nearestFloor(map, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]);
          return p ? [Math.max(b.x0, Math.min(b.x1, from[0] + d[0] * s)), Math.max(b.y0, Math.min(b.y1, from[1] + d[1] * s))] : from;
        });
      } else if (e.key === "Enter" && phase === "ask" && !(e.target as HTMLElement).closest("button")) { e.preventDefault(); call(); }
      else if ((e.key === "r" || e.key === "R") && phase === "end" && !e.metaKey && !e.ctrlKey) again();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, call, again, map, perUnit]);

  const tap = (e: React.PointerEvent<SVGSVGElement>) => {
    if (phase !== "ask" || !cam) return;
    const r = e.currentTarget.getBoundingClientRect();
    setAim(unproject(cam, e.clientX - r.left, e.clientY - r.top));
  };

  const [team, mapSlug, night] = pageKey.split(".");
  const all = night === "all";
  const whatHappened = writeAddress({ team, map: mapSlug, night, half: qs[0]?.side ?? "defender", pick: null, shown: true, win: 0 });
  const backTo = writeAddress({ team, map: mapSlug, night, half: "defender", pick: null, shown: false, win: 0 });

  if (!qs.length) {
    return (
      <div className="tb fi" data-ready="1">
        <Nav here="opponents" />
        <section className="tb-panel fi-none"><h1>Nothing to rehearse here.</h1><p>{page.team.name} on {map.name} has no habit strong enough to ask about.</p><a className="tb-btn" href={backTo}>Back to {page.team.name} on {map.name}</a></section>
      </div>
    );
  }

  const hits = guesses.filter((g, i) => g && metres(g, qs[i].at, perUnit) <= SPOT_ON).length;
  const off = q && guesses[qi] ? metres(guesses[qi]!, q.at, perUnit) : null;
  const ready = !!cam;

  return (
    <div className={`tb fi${phone ? " is-phone" : ""}${phase === "end" ? " is-end" : ""}`} data-ready={ready ? "1" : "0"} data-phase={phase}>
      {phase === "end" && <Nav here="opponents" />}
      {phase !== "end" && q && (
        <section className="tb-panel tb-clock fi-who">
          <p className="tb-match"><a href={backTo}>{page.team.name}</a> <span>{q.side === "defender" ? "defending" : "attacking"} {map.name}</span></p>
          <p className="tb-meta">{q.player} on {agentName(q.agent)}, {plural(q.matches, "earlier match", "earlier matches")}</p>
        </section>
      )}
      <div key="map" className="fi-map" ref={ref}>
        {cam && <Table cam={cam} map={map} phone={phone} phase={phase} q={q} qs={qs} qi={qi} ring={phase === "ask" ? ring : guesses[qi]} guesses={guesses}
          shown={shown} step={step} perUnit={perUnit} size={size} onTap={tap} />}
      </div>
      {phase === "ask" && q && (
        <section className="tb-panel fi-box" aria-live="polite">
          <div><h1>{askWords(q)}</h1><p>{ring ? "Move it, or call it." : phone ? "Tap the table. Then the real rounds land." : "Tap the table, or use the arrow keys. Then the real rounds land."}</p></div>
          <button type="button" className="tb-key fi-key" disabled={!ring} onClick={call}>That's my call</button>
        </section>
      )}
      {phase === "answer" && q && off !== null && (
        <section className="tb-panel fi-box" aria-live="polite">
          <div><h1 className="is-you">{shown >= 3 ? offWords(off) : "\u00a0"}</h1><p>{answerWords(q).replace(/ in 10\./, "\u00a0in\u00a010.")}</p></div>
          <button ref={keyRef} type="button" className="tb-key fi-key" onClick={onward}>{qi + 1 < qs.length ? "Next" : "See how you did"}</button>
        </section>
      )}
      {phase !== "end" && (
        <ol className="fi-steps" aria-label={`Question ${qi + 1} of ${qs.length}`}>
          {qs.map((_, j) => <li key={j} className={j < qi ? "is-done" : j === qi ? "is-now" : ""} />)}
        </ol>
      )}
      {phase === "end" && (
        <aside className="tb-panel fi-end">
          <p className="fi-small">{page.team.name} on {map.name}, {all ? "all footage" : "the night before"}</p>
          <h1>{endWords(hits, qs.length)}</h1>
          <ol>
            {qs.map((x, j) => {
              const g = guesses[j], d = g ? metres(g, x.at, perUnit) : null;
              return (
                <li key={j}>
                  <span className="fi-say">{sentence(x)}<small>expect {expectWords(x.expect)}</small></span>
                  <span className={`fi-off${d !== null && d <= SPOT_ON ? " is-hit" : ""}`}>
                    {d === null ? <b>–</b> : d <= SPOT_ON ? <b>Spot on</b> : <><b>{d}</b>m off</>}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="fi-act">
            <button type="button" className="tb-btn is-primary" onClick={again} autoFocus>Again</button>
            {!all && <a className="tb-btn" href={whatHappened}>Show what happened</a>}
          </div>
        </aside>
      )}
    </div>
  );
}

function Table({ cam, map, phone, phase, q, qs, qi, ring, guesses, shown, step, perUnit, size, onTap }: {
  cam: Cam; map: MapData; phone: boolean; phase: Phase; q: Finding | undefined; qs: Finding[]; qi: number; ring: XY | null; guesses: (XY | null)[];
  shown: number; step: number; perUnit: number; size: { w: number; h: number }; onTap: (e: React.PointerEvent<SVGSVGElement>) => void;
}) {
  const at = (p: XY) => project(cam, p[0], p[1]);
  const c = Math.cos((cam.tilt * Math.PI) / 180);
  const r = phone ? 8 : Math.max(10, Math.min(15, cam.K * 0.0165));
  const sites = map.sites.filter((s) => ["A", "B", "C"].includes(s.super));
  const shownQs = phase === "end" ? qs : q && phase === "answer" ? [q] : [];
  const most = Math.max(8, ...shownQs.flatMap((x) => x.stacks.map((k) => k.before)));
  const th = phone ? Math.min(3, 70 / most) : Math.min(5.2, 150 / most);

  // the real rounds: on the answer, every spot this player used it from, landing one chip at a time across the spots;
  // at the end, each question's main spot
  const stacks: PlacedStack[] = useMemo(() => {
    if (phase === "end") return qs.map((x, j) => { const [sx, sy] = at(x.at); return { key: `e${j}`, x: sx, y: sy, chips: [...Array(x.before[0])].map((_, i) => ({ key: `e${j}-${i}`, at: x.at, real: false, order: 0 })) }; });
    if (phase !== "answer" || !q || shown < 1) return [];
    const list = q.stacks.filter((k) => k.before > 0);
    const order = list.flatMap((k, s) => [...Array(k.before)].map((_, i) => ({ s, i, t: (i + 0.5) / k.before }))).sort((a, b) => a.t - b.t || a.s - b.s);
    const rank = new Map(order.map((o, n) => [`${o.s}-${o.i}`, n]));
    return list.map((k, s) => { const [sx, sy] = at(k.at); return { key: `s${qi}-${s}`, x: sx, y: sy, chips: [...Array(k.before)].map((_, i) => ({ key: `s${qi}-${s}-${i}`, at: k.at, real: false, order: rank.get(`${s}-${i}`)! })) }; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, q, qs, qi, shown >= 1, cam]);

  const wedge = phase === "answer" && q && shown >= 2 ? wedgeFor(q, at) : null;
  const main = phase === "answer" && q ? (() => { const [x, y] = at(q.at); return { x, y, top: y - q.before[0] * th - r * c }; })() : null;
  const R = r * 1.55;
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const hit = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const letters: Box[] = sites.map((s) => { const [x, y] = at(s.letter ?? s.at), g = cam.K * 0.045; return { x0: x - g, x1: x + g, y0: y - g * 1.1, y1: y + g * 0.9 }; });
  const stackBox = (k: PlacedStack, m = 0): Box => ({ x0: k.x - r - m, x1: k.x + r + m, y0: k.y - k.chips.length * th - r * c - m, y1: k.y + r * c + m });
  // a stack in front of a site letter steps back, never the letter (as on Opponents)
  const covering = new Set(stacks.filter((k) => letters.some((b) => hit(stackBox(k), b))).map((k) => k.key));
  // what a label must not cover: the site letters, every stack, and the main stack's count
  const solid: Box[] = [
    ...letters,
    ...stacks.map((k) => stackBox(k, 7)),
    ...(main ? [{ x0: main.x - 160, x1: main.x + 160, y0: main.top - 50, y1: main.top + 8 }] : []),
  ];
  const font = (px: number) => `500 ${px}px "IBM Plex Sans Condensed", sans-serif`;

  // the last screen: each stack says what it is ("smoke orb"), placed clear of letters, stacks and each other
  const names = phase === "end" ? (() => {
    const taken: Box[] = [];
    return stacks.map((k, j) => {
      const x = qs[j], text = WORDS[x.ability]?.[1] ?? x.official, w = textW(text, font(14)), h = 16;
      const top = k.y - k.chips.length * th - r * c;
      const tries: [number, number, "middle" | "start" | "end"][] = [
        [k.x, top - 8, "middle"], [k.x + r + 8, top + 10, "start"], [k.x - r - 8, top + 10, "end"], [k.x, k.y + r * c + h + 4, "middle"]];
      const boxOf = ([px, py, a]: (typeof tries)[0]): Box => { const x0 = a === "middle" ? px - w / 2 : a === "end" ? px - w : px; return { x0: x0 - 4, y0: py - h + 2, x1: x0 + w + 4, y1: py + 5 }; };
      const others = [...letters, ...stacks.filter((o) => o !== k).map((o) => stackBox(o, 4)), ...taken];
      const t = tries.find((tr) => { const b = boxOf(tr); return b.x0 > 0 && b.x1 < size.w && b.y0 > 0 && !others.some((o) => hit(b, o)); }) ?? tries[0];
      taken.push(boxOf(t));
      return <text key={k.key} className="fi-name" x={t[0]} y={t[1]} textAnchor={t[2]}>{text}</text>;
    });
  })() : null;

  const you = (g: XY, target: XY | null, k: string, label: boolean) => {
    const [x, y] = at(g), Ry = R * c;
    const d = target ? metres(g, target, perUnit) : null;
    let line = null, below = false;
    if (target && d !== null && d > SPOT_ON) {
      const [mx, my] = at(target), a = Math.atan2(my - y, mx - x);
      line = <line x1={x + R * Math.cos(a)} y1={y + Ry * Math.sin(a)} x2={mx - r * 1.3 * Math.cos(a)} y2={my - r * 1.3 * c * Math.sin(a)} />;
      below = my < y; // the label goes on the side away from the line
    }
    const text = d === null ? "you" : d <= SPOT_ON ? "you, spot on" : `you, ${d} m off`;
    // above, below, right, left: the first place clear of the letters and the stacks, away from the line first
    const w = textW(text, font(15)), h = 18;
    const spots: [number, number, "middle" | "start" | "end"][] = [
      [x, y - Ry - 8, "middle"], [x, y + Ry + h + 1, "middle"], [x + R + 8, y + 5, "start"], [x - R - 8, y + 5, "end"]];
    if (below) spots.unshift(spots.splice(1, 1)[0]);
    const boxOf = ([px, py, a]: (typeof spots)[0]) => { const x0 = a === "middle" ? px - w / 2 : a === "end" ? px - w : px; return { x0: x0 - 3, y0: py - h + 3, x1: x0 + w + 3, y1: py + 5 }; };
    const clear = (b: Box) => b.x0 > 0 && b.x1 < size.w && !solid.some((o) => hit(b, o));
    const [lx, ly, anchor] = spots.find((sp) => clear(boxOf(sp))) ?? spots[0];
    return (
      <g key={k} className="fi-you">
        {line}
        <ellipse cx={x} cy={y} rx={R} ry={Ry} />
        <ellipse cx={x} cy={y} rx={r * 0.32} ry={r * 0.32 * c} className="is-dot" />
        {label && <text x={lx} y={ly} textAnchor={anchor}>{text}</text>}
      </g>
    );
  };

  return (
    <>
      <div className="tb-floor" style={tiltStyle(cam)}>
        {/* the floor steps back once the real rounds are on it, so chips, the direction and your ring read first */}
        <Ground map={map} cam={cam} filter={`brightness(${phase === "ask" ? 0.94 : 0.8})`} />
        {sites.map((s) => { const p = s.letter ?? s.at; return <span key={s.super} className="tb-site sc-letter" style={{ left: cam.ox + p[0] * cam.K, top: cam.oy + standY(cam, p[0], p[1]) * cam.K, fontSize: cam.K * 0.085 }}>{s.super}</span>; })}
      </div>
      <svg className="tb-overlay fi-overlay" width={size.w} height={size.h} onPointerDown={onTap} role="img"
        aria-label={phase === "ask" ? `${map.name}. Tap where you think, or move the ring with the arrow keys.` : `${map.name}.`}
        style={{ cursor: phase === "ask" ? "crosshair" : undefined }}>
        <defs>{wedge && <radialGradient id="fi-beam" gradientUnits="userSpaceOnUse" cx={wedge.x} cy={wedge.y} r={wedge.R}><stop offset="0" stopColor="#f4f3ef" stopOpacity=".6" /><stop offset="1" stopColor="#f4f3ef" stopOpacity="0" /></radialGradient>}</defs>
        {wedge && <polygon className="fi-beam" fill="url(#fi-beam)" points={wedge.pts} />}
        <ChipStacks stacks={stacks.filter((k) => !covering.has(k.key))} r={r} th={th} c={c} stagger={phase === "answer"} count={false} stepMs={step} />
        {covering.size > 0 && <g className="sc-behind"><ChipStacks stacks={stacks.filter((k) => covering.has(k.key))} r={r} th={th} c={c} stagger={phase === "answer"} count={false} stepMs={step} /></g>}
        {names}
        {main && shown >= 2 && q && (
          <g className="sc-tag fi-tag" textAnchor={main.x > size.w - 170 ? "end" : "start"}>
            <line x1={main.x} y1={main.top + 3} x2={main.x + (main.x > size.w - 170 ? -1 : 1) * (r + 10)} y2={main.top - 10} />
            <text x={main.x + (main.x > size.w - 170 ? -1 : 1) * (r + 15)} y={main.top - (phone ? 15 : 20)} className="n">{q.before[0]}<tspan> of {q.before[1]}</tspan></text>
            <text x={main.x + (main.x > size.w - 170 ? -1 : 1) * (r + 15)} y={main.top + 2}>from {q.place}</text>
          </g>
        )}
        {phase === "ask" && ring && you(ring, null, "ask", true)}
        {phase === "answer" && ring && q && you(ring, shown >= 3 ? q.at : null, "answer", true)}
        {phase === "end" && guesses.map((g, j) => (g ? you(g, qs[j].at, `end${j}`, false) : null))}
      </svg>
    </>
  );
}
