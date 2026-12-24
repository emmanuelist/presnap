import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { deathTime, formatClock, positionAt, trailUntil } from "../tape";
import type { Drill, MapData, Site, XY } from "../types";
import { boxOf, fit, lerpCam, pad, project, tiltStyle, type Box, type Cam, type Rect } from "./camera";
import { declutter, overlaps, placeSiteLetter, placeTags, type Rect2 } from "./layout";
import { floorMask, renderSlab } from "./slab";
import "./table.css";

// The tactics table: one stage for the playing tape, the freeze, the
// look-alike reveal and the round playing out. On desktop the camera looks
// straight down while the tape plays, then tilts to the table at the freeze.

export type TablePhase = "rolling" | "call" | "landing" | "reveal";

interface Props {
  drill: Drill;
  map: MapData;
  phase: TablePhase;
  t: number;
  clock: { kind: "round" | "spike"; seconds: number };
  playing: boolean;
  speed: number;
  call: Site | null;
  revealUntil: number;
  onCall: (s: Site) => void;
  onRewatch: () => void;
  onTogglePlay: () => void;
  onSpeed: (s: number) => void;
  onWatchRound: () => void;
}

const TRAIL_SECONDS = 5;
const PRESS_MS = 130; // let the key travel before the screen changes
const CAMERA_MS = 800; // playing view -> table, under a second
const TILT = 24;
const LAND_TOTAL_MS = 4200; // every similar round lands inside this (brief: under 5 s)
const PHONE_MAX = 700;

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (f: number) => (f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2);

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** The played area of the map, ignoring stray cells. */
function floorBox(map: MapData): Box {
  const { n, keep } = floorMask(map);
  const pts: [number, number][] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (keep[j * n + i]) pts.push([i / n, j / n]);
  const b = boxOf(pts);
  return { x0: b.x0, y0: b.y0, x1: b.x1 + 1 / n, y1: b.y1 + 1 / n };
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textW(s: string, font: string) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  measureCtx!.font = font;
  return measureCtx!.measureText(s).width;
}

const inflate = (r: Rect2, m: number): Rect2 => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });

/**
 * Fit `box` into `rect`, then shrink about the rect's centre until every point
 * lands on screen and clear of the panels. This is the "every living player is
 * fully visible" rule, applied to every position the camera will have to show.
 */
function fitVisible(box: Box, rect: Rect, tilt: number, P: number, pts: XY[], size: { w: number; h: number }, panels: Rect2[], margin: number): Cam {
  const visible = (cam: Cam) =>
    pts.every(([wx, wy]) => {
      const [x, y] = project(cam, wx, wy);
      if (x < margin || y < margin || x > size.w - margin || y > size.h - margin) return false;
      const b = { x0: x - margin, y0: y - margin, x1: x + margin, y1: y + margin };
      return !panels.some((p) => overlaps(b, p));
    });
  // largest scale first; at each scale, try sliding the table a little before giving up size
  const slides: [number, number][] = [[0, 0], [-40, 0], [0, -30], [-40, -30], [-80, 0], [-80, -30], [40, 0], [0, 30], [-120, -30]];
  for (let f = 1; f > 0.6; f -= 0.02) {
    const r = { x: rect.x + (rect.w * (1 - f)) / 2, y: rect.y + (rect.h * (1 - f)) / 2, w: rect.w * f, h: rect.h * f };
    for (const [dx, dy] of slides) {
      const cam = fit(box, { ...r, x: r.x + dx, y: r.y + dy }, tilt, P);
      if (visible(cam)) return cam;
    }
  }
  return fit(box, rect, tilt, P);
}

interface Piece { id: string; name: string; agent: string | null; side: "attack" | "defend"; at: XY; trail: XY[] }

export function TableScreen(props: Props) {
  const { drill, map, phase, t, clock, call } = props;
  const [stageRef, size] = useSize<HTMLDivElement>();
  const phone = size.w > 0 && size.w < PHONE_MAX;
  const slab = useMemo(() => renderSlab(map, 2400), [map]);
  const mask = useMemo(() => floorMask(map), [map]);
  const fbox = useMemo(() => pad(floorBox(map), 0.01), [map]);
  const looks = drill.evidence.lookalikes;

  // ── panels over the map (desktop): measured, so the camera can keep players out from under them
  const clockRef = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const [panels, setPanels] = useState<Rect2[]>([]);
  useLayoutEffect(() => {
    if (!size.w || phone) return setPanels([]);
    const stage = stageRef.current!.getBoundingClientRect();
    setPanels([clockRef.current, boxRef.current].flatMap((el) => {
      if (!el) return [];
      const r = el.getBoundingClientRect();
      return [{ x0: r.left - stage.left, y0: r.top - stage.top, x1: r.right - stage.left, y1: r.bottom - stage.top }];
    }));
  }, [size, phone, stageRef]);

  // ── every position each camera must show: the playing view holds the tape up to the
  // freeze; the table holds the freeze, the similar rounds, and the round playing out
  const positions = useMemo(() => {
    const play: XY[] = [];
    const table: XY[] = [];
    for (const p of drill.players) {
      const tr = drill.tracks[p.id] ?? [];
      const dead = deathTime(drill.kills, p.id) ?? Infinity;
      for (const [st, x, y] of tr) {
        if (st > dead) break;
        if (st >= drill.tapeStart && st <= drill.freezeAt) play.push([x, y]);
        if (st >= drill.freezeAt && st <= props.revealUntil) table.push([x, y]);
      }
      const f = positionAt(tr, drill.freezeAt);
      if (f && dead > drill.freezeAt) { play.push(f); table.push(f); }
    }
    for (const l of looks) table.push(...l.positions, l.plant.at);
    table.push(drill.plant.at);
    return { play, table };
  }, [drill, looks, props.revealUntil]);
  const everyPos = useMemo(() => [...positions.play, ...positions.table], [positions]);

  const puckR = phone ? 9 : 13;

  // ── cameras: the playing view (flat) and the table (tilted on desktop, flat on the phone)
  const cams = useMemo(() => {
    const { w, h } = size;
    if (!w) return null;
    const margin = puckR + 6;
    if (phone) {
      // flat, full width, top-aligned; the box grows to hold every position plus a puck's margin
      const box = boxOf([[fbox.x0, fbox.y0], [fbox.x1, fbox.y1], ...everyPos]);
      const K0 = (w - 16) / (box.x1 - box.x0);
      const m = margin / K0;
      const b = { x0: box.x0 - m, y0: box.y0 - m, x1: box.x1 + m, y1: box.y1 + m };
      const K = (w - 16) / (b.x1 - b.x0);
      const cam: Cam = { K, ox: 8 - b.x0 * K, oy: 4 - b.y0 * K, tilt: 0, P: 900, cx: w / 2, cy: 0 };
      return { play: cam, table: cam, box: b };
    }
    const play = fitVisible(fbox, { x: 300, y: 20, w: w - 600, h: h - 40 }, 0, 1100, positions.play, size, panels, margin);
    const table = fitVisible(fbox, { x: 10, y: 14, w: w - 20, h: h + 34 }, TILT, 1100, positions.table, size, panels, margin);
    return { play, table, box: fbox };
  }, [size, phone, fbox, everyPos, positions, panels, puckR]);

  // camera position: 0 = playing view, 1 = table. Moves at the freeze; cuts with reduced motion.
  const target = phase === "rolling" ? 0 : 1;
  const [camT, setCamT] = useState(target);
  const camTRef = useRef(camT);
  camTRef.current = camT;
  useEffect(() => {
    if (reduced() || phone) return setCamT(target);
    const from = camTRef.current;
    if (from === target) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const f = Math.min(1, (now - t0) / CAMERA_MS);
      setCamT(from + (target - from) * ease(f));
      if (f < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, phone]);
  const cam: Cam | null = cams ? lerpCam(cams.play, cams.table, camT) : null;

  // ── pieces at time t
  const pieces: Piece[] = useMemo(
    () =>
      drill.players.flatMap((p) => {
        const d = deathTime(drill.kills, p.id);
        if (d != null && d <= t) return [];
        const tr = drill.tracks[p.id] ?? [];
        const at = positionAt(tr, t);
        if (!at) return [];
        return [{ id: p.id, name: p.name, agent: p.agent, side: p.side, at,
          trail: trailUntil(tr.filter((s) => s[0] >= t - TRAIL_SECONDS), t) }];
      }),
    [drill, t],
  );

  // screen positions, pushed apart a few px where players stand together
  const screen = useMemo(() => {
    if (!cam) return new Map<string, [number, number]>();
    const raw = pieces.map((p) => project(cam, p.at[0], p.at[1]));
    const sep = declutter(raw, puckR * 2 + 3, puckR * 1.3);
    return new Map(pieces.map((p, i) => [p.id, sep[i]]));
  }, [cam, pieces, puckR]);

  // ── site letters: on clear floor near the site, never over a hole or a player
  const sites = useMemo(() => map.sites.filter((s) => s.super === "A" || s.super === "B"), [map]);
  const letterPx = cams ? (phone ? 34 : Math.max(52, cams.table.K * 0.07)) : 52;
  const letters = useMemo(() => {
    if (!cams) return [];
    const K = cams.table.K;
    // clear of every player at the freeze, and of every plant marker the reveal will land
    // (a marker carries a count label to its right, so it gets a wider berth)
    const plantR = (phone ? 34 : 40) / K;
    const avoid: ([number, number] | [number, number, number])[] = [
      ...drill.players.flatMap((p) => {
        const at = positionAt(drill.tracks[p.id] ?? [], drill.freezeAt);
        return at ? [at] : [];
      }),
      ...[...looks.map((l) => l.plant.at), drill.plant.at].map(([x, y]): [number, number, number] => [x, y, plantR]),
    ];
    return sites.map((s) => ({
      site: s.super as Site,
      at: placeSiteLetter(mask, s.at, (letterPx * 0.36) / K, (letterPx * 0.42) / K, avoid, (puckR + 6) / K),
    }));
  }, [cams, sites, mask, drill, looks, letterPx, puckR, phone]);

  // keys follow the map: order by where each site sits on screen
  const keyOrder = useMemo(() => {
    if (!cam) return ["B", "A"] as Site[];
    return [...letters].sort((a, b) => project(cam, a.at[0], a.at[1])[0] - project(cam, b.at[0], b.at[1])[0]).map((l) => l.site);
  }, [cam, letters]);

  // ── the look-alike reveal: one round at a time, its five positions, then its real plant
  const [landMs, setLandMs] = useState(0);
  const [landRun, setLandRun] = useState(0); // bump to replay
  const perRound = looks.length ? LAND_TOTAL_MS / looks.length : 0;
  const landEnd = looks.length * perRound;
  const landStart = useRef(0); // the loop reads its start from here, so a skip can move it
  useEffect(() => {
    if (phase !== "landing") return;
    if (reduced()) return setLandMs(landEnd);
    setLandMs(0);
    let raf = 0;
    landStart.current = performance.now() + 250; // let the camera settle first
    const step = (now: number) => {
      const ms = Math.max(0, now - landStart.current);
      setLandMs(Math.min(ms, landEnd));
      if (ms < landEnd) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase, landRun, landEnd]);
  const skipLanding = useCallback(() => {
    landStart.current = performance.now() - landEnd - 1;
    setLandMs(landEnd);
  }, [landEnd]);
  const landing = phase === "landing" || phase === "reveal";
  const landed = phase === "reveal" ? looks.length : Math.min(looks.length, Math.floor(landMs / perRound + 1e-9) + (landMs > 0 ? 1 : 0));
  const landDone = phase === "reveal" || landMs >= landEnd;
  // within the round now landing: positions at 0, plant marker after 40% of its slot
  const slotF = (i: number) => (phase === "reveal" ? 1 : Math.max(0, Math.min(1, (landMs - i * perRound) / perRound)));
  const plantsShown = looks.filter((_, i) => slotF(i) >= 0.4);
  const tally = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of plantsShown) c[l.site] = (c[l.site] ?? 0) + 1;
    return c;
  }, [plantsShown]);

  // ── keyboard: A/B press the key; during the reveal any key skips, G replays
  const [down, setDown] = useState<Site | null>(null);
  useEffect(() => { if (phase === "call") setDown(null); }, [phase]);
  const press = useCallback((s: Site) => {
    if (down) return;
    setDown(s);
    setTimeout(() => props.onCall(s), reduced() ? 0 : PRESS_MS);
  }, [down, props]);
  const replay = useCallback(() => { setLandMs(0); setLandRun((n) => n + 1); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (phase === "call" && (k === "a" || k === "b")) {
        e.stopImmediatePropagation();
        press(k.toUpperCase() as Site);
      } else if (phase === "landing") {
        e.stopImmediatePropagation();
        if (k === "g") replay();
        else if (!landDone) skipLanding();
        else if (k === " " || k === "enter") { e.preventDefault(); props.onWatchRound(); }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [phase, press, replay, landDone, skipLanding, props]);

  // ── tags on the attackers, clear of each other, every puck, and the panels
  const nameFont = `600 ${phone ? 12 : 15}px "IBM Plex Sans Condensed"`;
  const agentFont = `500 ${phone ? 9 : 10}px "IBM Plex Mono"`;
  const attackers = pieces.filter((p) => p.side === "attack");
  const tags = useMemo(() => {
    if (!cam) return [];
    const pucks: Rect2[] = [...screen.values()].map(([x, y]) => inflate({ x0: x, y0: y, x1: x, y1: y }, puckR + 1));
    const anchors = attackers.map((p) => {
      const [x, y] = screen.get(p.id)!;
      const w = Math.max(textW(p.name, nameFont), textW((p.agent ?? "").toUpperCase(), agentFont)) + 16;
      return { id: p.id, x, y, w, h: phone ? 32 : 38 };
    });
    const letterBoxes = letters.map((l) => {
      const [x, y] = project(cam, l.at[0], l.at[1]);
      return { x0: x - letterPx * 0.4, y0: y - letterPx * 0.5, x1: x + letterPx * 0.4, y1: y + letterPx * 0.5 };
    });
    return placeTags(anchors, [...pucks, ...letterBoxes, ...panels.map((p) => inflate(p, 6))], size, puckR + 6);
  }, [cam, screen, attackers, nameFont, agentFont, phone, panels, size, puckR, letters, letterPx]);

  // ── callouts: quieter than names, and they step aside for anything that matters
  const calloutFont = `500 ${phone ? 9 : 11}px "IBM Plex Mono"`;
  const callouts = useMemo(() => {
    if (!cam) return [];
    const taken: Rect2[] = [
      ...tags.map((g) => inflate({ x0: g.x, y0: g.y, x1: g.x + g.w, y1: g.y + g.h }, 4)),
      ...[...screen.values()].map(([x, y]) => inflate({ x0: x, y0: y, x1: x, y1: y }, puckR + 4)),
      ...letters.map((l) => {
        const [x, y] = project(cam, l.at[0], l.at[1]);
        return { x0: x - letterPx * 0.5, y0: y - letterPx * 0.55, x1: x + letterPx * 0.5, y1: y + letterPx * 0.55 };
      }),
      ...panels.map((p) => inflate(p, 4)),
    ];
    const out: { text: string; x: number; y: number }[] = [];
    for (const c of map.callouts) {
      if (c.super.endsWith("Side")) continue;
      const text = (c.super === "Mid" ? c.region : `${c.super} ${c.region}`).toUpperCase();
      const [x, y] = project(cam, c.at[0], c.at[1]);
      const w = textW(text, calloutFont) * 1.12 + 6;
      const b = { x0: x - w / 2, y0: y - 9, x1: x + w / 2, y1: y + 9 };
      if (b.x0 < 0 || b.x1 > size.w || b.y0 < 0 || b.y1 > size.h) continue;
      if (taken.some((q) => overlaps(b, q))) continue;
      taken.push(b);
      out.push({ text, x, y });
    }
    return out;
  }, [cam, tags, screen, letters, letterPx, panels, map, calloutFont, size, puckR]);

  // ── light: at the freeze everything but the attackers, their trails and the two sites dims
  const focus = phase === "call" ? 1 : phase === "landing" ? 0.55 : 0;
  const spots = useMemo(() => {
    if (!cam) return [];
    const r = phone ? 110 : 250;
    return [
      ...attackers.map((p) => ({ xy: screen.get(p.id)!, r })),
      ...letters.map((l) => ({ xy: project(cam, l.at[0], l.at[1]), r: r * 0.85 })),
    ];
  }, [cam, attackers, screen, letters, phone]);

  const s = drill.source;
  const team = drill.attack.name.split(" ")[0];
  const stopped = phase !== "rolling" && phase !== "reveal";
  const clockLabel = stopped ? "Tape stopped" : clock.kind === "spike" ? "Spike" : phase === "reveal" ? "Rolling on" : "Round";
  const freezeClock = formatClock(drill.roundClock - drill.freezeAt);
  const plantShown = phase === "reveal" && t >= drill.plant.t;

  // plant markers that land on the same spot share one marker and a count
  const plantGroups = useMemo(() => {
    if (!cam) return [];
    const groups: { x: number; y: number; site: Site; n: number; newest: boolean }[] = [];
    plantsShown.forEach((l, i) => {
      const [x, y] = project(cam, l.plant.at[0], l.plant.at[1]);
      const g = groups.find((q) => Math.hypot(q.x - x, q.y - y) < 8);
      const newest = i === plantsShown.length - 1 && phase === "landing" && !landDone;
      if (g) { g.n++; g.newest ||= newest; } else groups.push({ x, y, site: l.site, n: 1, newest });
    });
    return groups;
  }, [cam, plantsShown, phase, landDone]);

  const keys = (
    <div className="tb-keys" role="group" aria-label="Call the site">
      {keyOrder.map((site) => (
        <button key={site} type="button" className={`tb-key${down === site ? " is-down" : ""}`}
          onClick={() => press(site)} aria-keyshortcuts={site} aria-label={`Site ${site}`}>
          <span className="tb-key-cap">{site}</span>
        </button>
      ))}
    </div>
  );

  const ticks = (
    <ol className="tb-ticks" aria-label={`Rounds that looked like this: ${plantsShown.length} of ${looks.length} shown`}>
      {looks.map((l, i) => {
        const shown = slotF(i) >= 0.4;
        return (
          <li key={`${l.series}-${l.round}`} className={shown ? "is-in" : ""} title={shown ? `${l.opponent}, ${l.date}, round ${l.round}: ${l.site}` : undefined}>
            {shown ? l.site : ""}
          </li>
        );
      })}
    </ol>
  );

  const tallyText = keyOrder.map((site) => `${site} ${tally[site] ?? 0}`).join(" · ");
  const majority = keyOrder.reduce((a, b) => ((tally[b] ?? 0) > (tally[a] ?? 0) ? b : a), keyOrder[0]);

  const callPanel = (
    <>
      {phase === "rolling" && (
        <div className="tb-roll">
          <h1>The tape stops at <span className="num">{freezeClock}</span>.</h1>
          <p>Watch where {team} go before anyone commits.</p>
          <div className="tb-controls">
            <button type="button" className="tb-btn" onClick={props.onTogglePlay} aria-keyshortcuts="Space">
              {props.playing ? "Pause" : "Play"}{!phone && <kbd>Space</kbd>}
            </button>
            <button type="button" className="tb-btn" onClick={() => props.onSpeed(props.speed >= 4 ? 1 : props.speed * 2)}
              aria-label={`Speed ${props.speed} times, change`}>
              <span className="num">{props.speed}×</span>
            </button>
          </div>
        </div>
      )}
      {phase === "call" && (
        <>
          <div className="tb-ask">
            <h1>Where do {team} plant?</h1>
            <button type="button" className="tb-rewatch" onClick={props.onRewatch} aria-keyshortcuts="R">
              Rewatch{!phone && <kbd>R</kbd>}
            </button>
          </div>
          {keys}
        </>
      )}
      {landing && (
        <div className="tb-land" aria-live="off">
          <p className="tb-eyebrow">You called <b>{call}</b></p>
          <h1>{landDone
            ? <>Rounds like this went <b>{majority}</b> in <span className="num">{tally[majority] ?? 0} of {looks.length}</span></>
            : <>Rounds that looked like this</>}</h1>
          {ticks}
          <div className="tb-land-foot">
            {!landDone && <span className="num tb-tally">{tallyText}</span>}
            {phase === "landing" && landDone && (
              <span className="tb-land-actions">
                <button type="button" className="tb-btn" onClick={replay} aria-keyshortcuts="G">Replay{!phone && <kbd>G</kbd>}</button>
                <button type="button" className="tb-btn is-primary" onClick={props.onWatchRound} aria-keyshortcuts="Space" autoFocus>
                  Watch the round{!phone && <kbd>Space</kbd>}
                </button>
              </span>
            )}
            {phase === "reveal" && <span className="tb-note">Playing to the plant at <span className="num">{props.speed}×</span></span>}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className={`tb${phone ? " is-phone" : ""}`} data-phase={phase}>
      {phone && <ClockPanel ref={clockRef} drill={drill} time={formatClock(clock.seconds)} label={clockLabel} stopped={stopped} />}
      <div className="tb-stage" ref={stageRef}
        style={phone && cams ? { height: Math.ceil(cams.table.oy + cams.box.y1 * cams.table.K + 4) } : undefined}>
        {cam && (
          <>
            <div className="tb-floor" style={tiltStyle(cam)}>
              <img src={slab} alt="" style={{ left: cam.ox, top: cam.oy, width: cam.K, height: cam.K }} />
              {letters.map((l) => (
                <span key={l.site} className="tb-site" style={{ left: cam.ox + l.at[0] * cam.K, top: cam.oy + l.at[1] * cam.K, fontSize: letterPx }}>
                  {l.site}
                </span>
              ))}
            </div>
            <svg className="tb-overlay" width={size.w} height={size.h} role="img"
              aria-label={`${drill.mapName}. ${drill.lookAtFreeze.map((p) => `${p.name} in ${p.where}`).join(", ")}.`}>
              <defs>
                <radialGradient id="tb-spot">
                  <stop offset="0.25" stopColor="#000" stopOpacity="1" />
                  <stop offset="1" stopColor="#000" stopOpacity="0" />
                </radialGradient>
                <mask id="tb-dim-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={size.w} height={size.h}>
                  <rect width={size.w} height={size.h} fill="#fff" />
                  {spots.map((q, i) => (
                    <ellipse key={i} cx={q.xy[0]} cy={q.xy[1]} rx={q.r} ry={q.r * 0.82} fill="url(#tb-spot)" />
                  ))}
                </mask>
                <filter id="tb-contact" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" /></filter>
              </defs>
              <rect className="tb-dim" width={size.w} height={size.h} mask="url(#tb-dim-mask)" style={{ opacity: focus }} />
              <g className="tb-callouts">
                {callouts.map((c) => <text key={c.text} x={c.x} y={c.y}>{c.text}</text>)}
              </g>

              {landing && (
                <g className="tb-ghosts">
                  {looks.map((l, i) => {
                    const f = slotF(i);
                    if (f <= 0) return null;
                    const current = phase === "landing" && !landDone && i === landed - 1;
                    const pop = Math.min(1, f / 0.2);
                    return (
                      <g key={`${l.series}-${l.round}`} className={current ? "is-current" : ""} style={{ opacity: current ? pop : 0.55 }}>
                        {l.positions.map(([wx, wy], k) => {
                          const [x, y] = project(cam, wx, wy);
                          return <circle key={k} cx={x} cy={y} r={(phone ? 5 : 8) * (0.6 + 0.4 * pop)} />;
                        })}
                      </g>
                    );
                  })}
                  {plantGroups.map((g, i) => (
                    <g key={i} transform={`translate(${g.x} ${g.y})`} className={`tb-plant${g.newest ? " is-new" : ""}`}>
                      <rect x={-7} y={-7} width={14} height={14} transform="rotate(45)" />
                      {g.n > 1 && <text x={15} y={1}>×{g.n}</text>}
                    </g>
                  ))}
                </g>
              )}

              <g className="tb-defenders">
                {pieces.filter((p) => p.side === "defend").map((p) => {
                  const [x, y] = screen.get(p.id)!;
                  return <circle key={p.id} cx={x} cy={y} r={puckR - 3} />;
                })}
              </g>
              <g className="tb-trails">
                {attackers.map((p) => {
                  const pts = p.trail.map((q) => project(cam, q[0], q[1]));
                  return pts.slice(1).map((q, i) => (
                    <line key={`${p.id}-${i}`} x1={pts[i][0]} y1={pts[i][1]} x2={q[0]} y2={q[1]}
                      style={{ opacity: 0.08 + 0.62 * ((i + 1) / (pts.length - 1)) }} />
                  ));
                })}
              </g>
              <g className="tb-leaders">
                {tags.map((g) => {
                  const ex = Math.max(g.x, Math.min(g.px, g.x + g.w));
                  const ey = Math.max(g.y, Math.min(g.py, g.y + g.h));
                  const dx = ex - g.px, dy = ey - g.py, L = Math.hypot(dx, dy) || 1;
                  if (L < puckR + 3) return null;
                  return <line key={g.id} x1={g.px + (dx / L) * (puckR + 2)} y1={g.py + (dy / L) * (puckR + 2)} x2={ex} y2={ey} />;
                })}
              </g>
              <g className="tb-pucks">
                {attackers.map((p) => {
                  const [x, y] = screen.get(p.id)!;
                  return (
                    <g key={p.id} transform={`translate(${x} ${y})`}>
                      <ellipse cx={1.5} cy={puckR * 0.55} rx={puckR * 1.05} ry={puckR * 0.6} className="tb-contact" filter="url(#tb-contact)" />
                      <circle cy={2} r={puckR} className="tb-puck-side" />
                      <circle r={puckR} className="tb-puck-top" />
                    </g>
                  );
                })}
              </g>
              {plantShown && (() => {
                const [x, y] = project(cam, drill.plant.at[0], drill.plant.at[1]);
                return (
                  <g className="tb-plant is-real" transform={`translate(${x} ${y})`}>
                    <rect x={-8} y={-8} width={16} height={16} transform="rotate(45)" />
                  </g>
                );
              })()}
              <g className="tb-tags">
                {tags.map((g) => {
                  const p = pieces.find((q) => q.id === g.id)!;
                  return (
                    <g key={g.id} transform={`translate(${g.x} ${g.y})`}>
                      <rect width={g.w} height={g.h} rx={2} />
                      <text className="tb-tag-name" x={8} y={phone ? 14 : 17}>{p.name}</text>
                      <text className="tb-tag-agent" x={8} y={phone ? 26 : 31}>{(p.agent ?? "").toUpperCase()}</text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </>
        )}

        {!phone && <ClockPanel ref={clockRef} drill={drill} time={formatClock(clock.seconds)} label={clockLabel} stopped={stopped} />}
        {!phone && (
          <section ref={boxRef} className="tb-panel tb-callbox" aria-label="Your call">
            {callPanel}
          </section>
        )}
      </div>

      {phone && (
        <>
          <ul className="tb-legend" aria-label="Legend">
            <li className="is-attack">{drill.attack.name} attacking</li>
            <li className="is-defend">{drill.defend.name} defending</li>
          </ul>
          <p className="tb-below">
            {s.event} · {s.stage}<br />
            {new Date(s.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
            {" · "}loadout <span className="num">{s.loadout.attack.toLocaleString("en-US")}</span> v{" "}
            <span className="num">{s.loadout.defend.toLocaleString("en-US")}</span>
          </p>
          <section className="tb-dock" aria-label="Your call">{callPanel}</section>
        </>
      )}
      <div className="sr-only" aria-live="polite">
        {landing && landDone ? `Rounds that looked like this: ${tallyText}, of ${looks.length}.` : ""}
      </div>
    </div>
  );
}

function ClockPanel({ ref, drill, time, label, stopped }: {
  ref: React.Ref<HTMLElement>; drill: Drill; time: string; label: string; stopped: boolean;
}) {
  const s = drill.source;
  return (
    <section ref={ref} className={`tb-panel tb-clock${stopped ? " is-stopped" : ""}`} aria-label="Round">
      <div className="tb-clock-row">
        <span className="tb-time num">{time}</span>
        <span className="tb-clock-label">{label}</span>
      </div>
      <hr className="tb-rule" />
      <p className="tb-match">{drill.attack.name} <span>attacking</span> {drill.defend.name}</p>
      <p className="tb-meta">
        {drill.mapName} · Map {s.game} · Round {s.round} · <b>{s.score.attack}–{s.score.defend}</b>
      </p>
    </section>
  );
}
