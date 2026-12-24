import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { deathTime, formatClock, positionAt, trailUntil } from "../tape";
import type { Drill, MapData, Site, XY } from "../types";
import { boxOf, fit, lerpCam, pad, project, tiltStyle, type Box, type Cam, type Rect } from "./camera";
import type { RoundRecord } from "../session";
import { possessive, shortTeam } from "../teams";
import { declutter, inMapOrder, overlaps, placeSiteLetter, placeTags, type Rect2 } from "./layout";
import { EndPanel, NextPanel, ResultPanel, StartPanel, useFocus, type Method } from "./panels";
import { landingAt, readOf, skips } from "./reveal";
import { floorMask, renderSlab } from "./slab";
import { zoneCanvas } from "./zones";
import "./table.css";

// The tactics table: one stage for the whole drill. The start, the playing
// tape, the freeze, the round playing on, the verdict, the rewind, the similar
// rounds landing, and the result. On desktop the camera looks straight down
// while the tape plays, then tilts to the table at the freeze.

export type TablePhase = "brief" | "rolling" | "call" | "reveal" | "verdict" | "rewind" | "landing" | "result" | "end";

/** Where the player is in the session: one tick per round, filled if read right. */
export interface Progress {
  index: number;
  total: number;
  /** per round played so far: true read right, false not */
  results: (boolean | undefined)[];
  /** this round opens on its own after a moment (every round but a session's first) */
  auto: boolean;
  last: boolean;
  records: RoundRecord[];
  /** drill id -> label for the end list */
  labels: Record<string, { round: number; score: string; map: string; opponent: string }>;
}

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
  onDone: () => void;
  onRoll: () => void;
  onAgain: () => void;
  /** jump to the next step of the reveal: plant, then rewind, then landing */
  onSkip: () => void;
  onNext: () => void;
  progress: Progress;
  /** the method's score on every testable round, from the pipeline */
  method: Method | null;
}

const TRAIL_SECONDS = 5;
const PRESS_MS = 130; // let the key travel before the screen changes
const CAMERA_MS = 800; // playing view -> table, under a second
const TILT = 24;
const LAND_TOTAL_MS = 4200; // every similar round lands inside this (brief: under 5 s)
const PHONE_MAX = 700;
const HIT_SCALE = 1.2; // the planted site's letter grows by this at the verdict (table.css .tb-site.is-hit)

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
  }, [size, phone, stageRef, phase === "result" || phase === "end"]);

  // ── every position each camera must show: the playing view holds the tape up to the
  // freeze; the table holds the freeze, the similar rounds, and the round playing out
  const positions = useMemo(() => {
    const play: XY[] = [];
    const table: XY[] = [];
    const rest: XY[] = []; // after the plant, for the result view's "play on"
    for (const p of drill.players) {
      const tr = drill.tracks[p.id] ?? [];
      const dead = deathTime(drill.kills, p.id) ?? Infinity;
      for (const [st, x, y] of tr) {
        if (st > dead) break;
        if (st >= drill.tapeStart && st <= drill.freezeAt) play.push([x, y]);
        if (st >= drill.freezeAt && st <= props.revealUntil) table.push([x, y]);
        if (st > props.revealUntil) rest.push([x, y]);
      }
      const f = positionAt(tr, drill.freezeAt);
      if (f && dead > drill.freezeAt) { play.push(f); table.push(f); }
    }
    for (const l of looks) table.push(...l.positions, l.plant.at);
    table.push(drill.plant.at);
    return { play, table, result: [...table, ...rest] };
  }, [drill, looks, props.revealUntil]);
  const everyPos = useMemo(() => [...positions.play, ...positions.result], [positions]);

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
      return { play: cam, table: cam, result: cam, box: b };
    }
    // the panels are measured; players keep clear of them, the floor may pass under a corner
    const play = fitVisible(fbox, { x: 20, y: 20, w: w - 40, h: h - 40 }, 0, 1100, positions.play, size, panels, margin);
    if (phase === "result" || phase === "end") {
      // the evidence column takes the right of the screen; the table holds the whole round
      const result = fitVisible(fbox, { x: 10, y: 14, w: w - 430, h: h + 34 }, TILT, 1100, positions.result, size, panels, margin);
      return { play, table: result, result, box: fbox };
    }
    const table = fitVisible(fbox, { x: 10, y: 14, w: w - 20, h: h + 34 }, TILT, 1100, positions.table, size, panels, margin);
    return { play, table, result: table, box: fbox };
  }, [size, phone, fbox, everyPos, positions, panels, puckR, phase]);

  // camera position: 0 = playing view, 1 = table. Moves at the freeze; cuts with reduced motion.
  const target = phase === "rolling" || phase === "brief" ? 0 : 1;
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
  const sites = useMemo(() => map.sites.filter((s) => s.super === "A" || s.super === "B" || s.super === "C"), [map]);
  const letterPx = cams ? (phone ? 34 : Math.max(52, cams.table.K * 0.07)) : 52;
  const letters = useMemo(() => {
    if (!cams) return [];
    const K = cams.table.K;
    // clear of every player at the freeze, and of every plant marker the reveal will land
    // (a marker carries a count label to its right, so it gets a wider berth)
    const plantR = (phone ? 34 : 40) / K;
    // ...and of every living player on the start screen and at the verdict, when the planted site's letter lights up
    const alive = (p: { id: string }, at: number) => (deathTime(drill.kills, p.id) ?? Infinity) > at;
    const avoid: ([number, number] | [number, number, number])[] = [
      ...[drill.tapeStart, drill.freezeAt, props.revealUntil].flatMap((when) => drill.players.flatMap((p) => {
        const at = alive(p, when) ? positionAt(drill.tracks[p.id] ?? [], when) : null;
        return at ? [at] : [];
      })),
    ];
    const plants = [...looks.map((l) => l.plant.at), drill.plant.at].map(([x, y]): [number, number, number] => [x, y, plantR]);
    return sites.map((s) => ({
      site: s.super as Site,
      // sized as it will be when lit at the verdict (CSS scales the hit letter by HIT_SCALE)
      at: placeSiteLetter(mask, s.at, (letterPx * 0.36 * HIT_SCALE) / K, (letterPx * 0.5 * HIT_SCALE) / K, avoid, (puckR + 6) / K, plants),
    }));
  }, [cams, sites, mask, drill, looks, letterPx, puckR, phone, props.revealUntil]);

  // keys follow the map: order by where each site sits on screen
  const keyOrder = useMemo(() => {
    if (!cam) return letters.map((l) => l.site);
    return inMapOrder(letters.map((l) => ({ site: l.site, x: project(cam, l.at[0], l.at[1])[0] })));
  }, [cam, letters]);

  // ── the look-alike reveal: one round at a time, its five positions, then its real plant
  const [landMs, setLandMs] = useState(0);
  const [landRun, setLandRun] = useState(0); // bump to replay
  const landEnd = LAND_TOTAL_MS;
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
  const landing = phase === "landing";
  const land = landingAt(landMs, looks.length, landEnd);
  const landDone = landing && land.done;
  // in the result every similar round's plant stays on the table
  const plantedCount = landing ? looks.filter((_, i) => land.planted(i)).length : 0;
  const plantsShown = useMemo(
    () => (landing ? looks.slice(0, plantedCount) : phase === "result" || phase === "end" ? looks : []),
    [landing, looks, plantedCount, phase],
  );
  const read = call ? readOf(call, drill.plant.site, looks) : null;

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
      // a held key repeats; a held A or B must not skip what follows the call
      if (!skips(e)) return;
      const k = e.key.toLowerCase();
      if (phase === "call" && keyOrder.includes(k.toUpperCase() as Site)) {
        e.stopImmediatePropagation();
        press(k.toUpperCase() as Site);
      } else if (phase === "reveal" || phase === "verdict" || phase === "rewind") {
        // six rounds in a row: one fresh key press moves on a step (held keys never do)
        e.stopImmediatePropagation();
        e.preventDefault();
        props.onSkip();
      } else if (phase === "landing") {
        e.stopImmediatePropagation();
        if (k === "g") replay();
        else if (!landDone) skipLanding();
        else if (k === " " || k === "enter") { e.preventDefault(); props.onDone(); }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [phase, press, replay, landDone, skipLanding, props, keyOrder]);

  // plant markers that land on the same spot share one marker and a count
  const plantGroups = useMemo(() => {
    if (!cam) return [];
    const groups: { x: number; y: number; site: Site; n: number; newest: boolean }[] = [];
    plantsShown.forEach((l, i) => {
      const [x, y] = project(cam, l.plant.at[0], l.plant.at[1]);
      const g = groups.find((q) => Math.hypot(q.x - x, q.y - y) < 8);
      const newest = landing && !landDone && i === plantsShown.length - 1;
      if (g) { g.n++; g.newest ||= newest; } else groups.push({ x, y, site: l.site, n: 1, newest });
    });
    return groups;
  }, [cam, plantsShown, landing, landDone]);
  // a plant marker and its count, as a box the name tags keep off
  const plantPx = phone ? 7 : 10;
  const plantFont = `700 ${phone ? 17 : 24}px "IBM Plex Sans Condensed"`;
  const plantBoxes = useMemo(() => {
    // a diamond of half-side h reaches h·√2 from its centre; the count sits at 2h + 4
    const half = Math.max(plantPx * 1.5, (phone ? 17 : 24) / 2 + 2);
    const boxes: Rect2[] = plantGroups.map((g) => ({
      x0: g.x - plantPx * 1.5, y0: g.y - half,
      x1: g.x + (g.n > 1 ? plantPx * 2 + 4 + textW(String(g.n), plantFont) : plantPx * 1.5), y1: g.y + half,
    }));
    if (cam && (landing || phase === "result" || phase === "end")) {
      const [x, y] = project(cam, drill.plant.at[0], drill.plant.at[1]);
      boxes.push(inflate({ x0: x, y0: y, x1: x, y1: y }, plantPx * 1.5));
    }
    return boxes;
  }, [plantGroups, plantPx, plantFont, cam, landing, phase, drill, phone]);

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
    return placeTags(anchors, [...pucks, ...letterBoxes, ...plantBoxes.map((b) => inflate(b, 3)), ...panels.map((p) => inflate(p, 6))], size, puckR + 6);
  }, [cam, screen, attackers, nameFont, agentFont, phone, panels, size, puckR, letters, letterPx, plantBoxes]);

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

  // ── light, on the floor only: at the freeze everything but the attackers and the two
  // sites dims; at the verdict, the light falls on the planted site
  const focus = phase === "call" || phase === "verdict" ? 1 : phase === "landing" ? 0.8 : phase === "result" || phase === "end" ? 0.6 : 0;
  // while the result is open, the light falls on the quiet side (nobody attacking there at the stop)
  const quietSides = drill.atStop?.quiet ?? [];
  const quietZone = useMemo(
    () => ((phase === "result" || phase === "end") && quietSides.length ? zoneCanvas(map, quietSides, 0.55) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phase, map, quietSides.join()],
  );
  const spots = useMemo(() => {
    if (!cam) return [];
    const r = (phone ? 110 : 250) / cam.K; // floor units
    const hit = letters.find((l) => l.site === drill.plant.site);
    if (phase === "verdict" || phase === "result" || phase === "end") return [
      { xy: drill.plant.at, r: r * 1.1 },
      ...(hit ? [{ xy: hit.at, r: r * 0.7 }] : []),
    ];
    return [
      ...attackers.map((p) => ({ xy: p.at, r })),
      ...letters.map((l) => ({ xy: l.at, r: r * 0.85 })),
    ];
  }, [cam, attackers, letters, phone, phase, drill]);

  const s = drill.source;
  const team = shortTeam(drill.attack.name);
  const stopped = phase === "call" || phase === "landing";
  const clockLabel = stopped ? "Tape stopped" : phase === "rewind" ? "Rewinding" : clock.kind === "spike" ? "Spike" : phase === "reveal" ? "Rolling on" : "Round";
  const freezeClock = formatClock(drill.roundClock - drill.freezeAt);
  const afterCall = phase === "reveal" || phase === "verdict" || phase === "rewind";
  // the real plant stays marked from the moment it happens until the drill ends
  const plantShown = landing || phase === "result" || phase === "end" || (afterCall && (phase === "rewind" || t >= drill.plant.t));
  const answered = phase === "verdict" || phase === "rewind" || landing || phase === "result" || phase === "end";
  const planter = drill.players.find((p) => p.id === drill.plant.player)?.name ?? team;
  const current = landing ? looks[land.current] : undefined;
  const quiet = landing || phase === "rewind"; // tags, trails and defenders step back
  // on the phone's result the tags' lines cross over the small map; the panel names the players
  const hideTags = quiet || (phone && (phase === "result" || phase === "end"));
  const whyRef = useFocus<HTMLButtonElement>(landDone);


  const keys = (
    <div className="tb-keys" role="group" aria-label="Call the site" style={{ gridTemplateColumns: `repeat(${keyOrder.length}, 1fr)` }}>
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
        const shown = land.planted(i);
        return (
          <li key={`${l.series}-${l.round}`} className={shown ? "is-in" : ""} title={shown ? `${shortTeam(l.attack)} v ${shortTeam(l.opponent)}, ${l.date}, round ${l.round}: ${l.site}` : undefined}>
            {shown ? l.site : ""}
          </li>
        );
      })}
    </ol>
  );

  const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  const callPanel = (
    <>
      {phase === "brief" && (props.progress.auto
        ? <NextPanel drill={drill} onRoll={props.onRoll} phone={phone} />
        : <StartPanel drill={drill} order={keyOrder} onRoll={props.onRoll} phone={phone} />)}
      {phase === "result" && read && call && (
        <ResultPanel drill={drill} call={call} read={read} method={props.method} order={keyOrder}
          onAgain={props.onAgain} onPlayOn={props.onTogglePlay} onNext={props.onNext} last={props.progress.last}
          playing={props.playing} phone={phone} />
      )}
      {phase === "end" && <EndPanel progress={props.progress} />}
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
      {afterCall && (
        <div className="tb-land">
          <p className="tb-eyebrow">You called <b>{call}</b></p>
          {answered && read
            ? <p className={`tb-verdict ${read.right ? "is-right" : "is-wrong"}`}>{read.headline}</p>
            : <p className="tb-verdict is-pending">The round plays on</p>}
          <p className="tb-note">
            {phase === "rewind"
              ? <>Back to <span className="num">{freezeClock}</span>. Could you have read it?</>
              : answered
                ? <>{planter} plants with <span className="num">{formatClock(drill.roundClock - drill.plant.t)}</span> left</>
                : <>The real round, at <span className="num">{props.speed}×</span></>}
          </p>
        </div>
      )}
      {landing && read && (
        <div className="tb-land">
          <p className="tb-eyebrow">Could you have read it?</p>
          <h1>{landDone
            ? <>Rounds like this went <b>{read.majority}</b> in <span className="num">{read.agree} of {read.of}</span></>
            : <>Rounds that looked like this</>}</h1>
          {ticks}
          <div className="tb-land-foot">
            <span className="tb-note">
              {landDone
                ? <><span className="num">{read.of}</span> rounds from <span className="num">{read.matches}</span> earlier matches,{" "}
                  {drill.selection.own === 0 ? <>none of them {possessive(team)}</> : <><span className="num">{drill.selection.own}</span> of them {possessive(team)}</>}</>
                : current ? <>{shortTeam(current.attack)} v {shortTeam(current.opponent)}, {day(current.date)}, round <span className="num">{current.round}</span></> : null}
            </span>
            {landDone && (
              <span className="tb-land-actions">
                <button type="button" className="tb-btn" onClick={replay} aria-keyshortcuts="G">Replay{!phone && <kbd>G</kbd>}</button>
                <button ref={whyRef} type="button" className="tb-btn is-primary" onClick={props.onDone} aria-keyshortcuts="Space">
                  Why{!phone && <kbd>Space</kbd>}
                </button>
              </span>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className={`tb${phone ? " is-phone" : ""}`} data-phase={phase}>
      {phone && <ClockPanel ref={clockRef} drill={drill} time={formatClock(clock.seconds)} label={clockLabel} stopped={stopped} progress={props.progress} phone />}
      <div className="tb-stage" ref={stageRef}
        // a click on the table moves the reveal on a step, as a key press does
        onClick={afterCall ? (e) => { if (!(e.target as HTMLElement).closest("button")) props.onSkip(); } : undefined}
        style={phone && cams ? { height: Math.ceil(cams.table.oy + cams.box.y1 * cams.table.K + 4) } : undefined}>
        {cam && (
          <>
            <div className="tb-floor" style={tiltStyle(cam)}>
              <img src={slab} alt="" style={{ left: cam.ox, top: cam.oy, width: cam.K, height: cam.K }} />
              <FloorDim slab={slab} cam={cam} spots={spots} focus={focus} zone={quietZone} />
              {letters.map((l) => (
                <span key={l.site} className={`tb-site${answered ? (l.site === drill.plant.site ? " is-hit" : " is-out") : ""}`}
                  style={{ left: cam.ox + l.at[0] * cam.K, top: cam.oy + l.at[1] * cam.K, fontSize: letterPx }}>
                  {l.site}
                </span>
              ))}
            </div>
            <svg className="tb-overlay" width={size.w} height={size.h} role="img"
              aria-label={`${drill.mapName}. ${drill.lookAtFreeze.map((p) => `${p.name} in ${p.where}`).join(", ")}.`}>
              <defs>
                <filter id="tb-contact" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" /></filter>
              </defs>
              <g className="tb-callouts">
                {callouts.map((c) => <text key={c.text} x={c.x} y={c.y}>{c.text}</text>)}
              </g>

              {landing && (
                <g className="tb-ghosts">
                  {looks.map((l, i) => {
                    if (i === land.current || land.slot(i) <= 0) return null;
                    return (
                      <g key={`${l.series}-${l.round}`}>
                        {l.positions.map(([wx, wy], k) => {
                          const [x, y] = project(cam, wx, wy);
                          return <circle key={k} cx={x} cy={y} r={phone ? 3 : 4.5} />;
                        })}
                      </g>
                    );
                  })}
                </g>
              )}

              <g className="tb-defenders" style={{ opacity: quiet ? 0.22 : 1 }}>
                {pieces.filter((p) => p.side === "defend").map((p) => {
                  const [x, y] = screen.get(p.id)!;
                  return <circle key={p.id} cx={x} cy={y} r={puckR - 3} />;
                })}
              </g>
              <g className="tb-trails" style={{ opacity: quiet ? 0 : 1 }}>
                {attackers.map((p) => {
                  const pts = p.trail.map((q) => project(cam, q[0], q[1]));
                  return pts.slice(1).map((q, i) => (
                    <line key={`${p.id}-${i}`} x1={pts[i][0]} y1={pts[i][1]} x2={q[0]} y2={q[1]}
                      style={{ opacity: 0.08 + 0.62 * ((i + 1) / (pts.length - 1)) }} />
                  ));
                })}
              </g>
              <g className="tb-leaders" style={{ opacity: hideTags ? 0 : 1 }}>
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
                const h = phone ? 7 : 9;
                return (
                  <g className="tb-plant is-real" transform={`translate(${x} ${y})`}>
                    <rect x={-h} y={-h} width={h * 2} height={h * 2} transform="rotate(45)" />
                  </g>
                );
              })()}
              {(landing || phase === "result" || phase === "end") && (
                <g className="tb-ghosts">
                  {current && <CurrentRound key={land.current} cam={cam} positions={current.positions} pop={Math.min(1, land.slot(land.current) / 0.2)} phone={phone} />}
                  {plantGroups.map((g, i) => {
                    const h = phone ? 7 : 10;
                    return (
                      <g key={i} transform={`translate(${g.x} ${g.y})`} className={`tb-plant${g.newest ? " is-new" : ""}`}>
                        <rect x={-h} y={-h} width={h * 2} height={h * 2} transform="rotate(45)" />
                        {g.n > 1 && <text x={h * 2 + 4} y={1}>{g.n}</text>}
                      </g>
                    );
                  })}
                </g>
              )}
              <g className="tb-tags" style={{ opacity: hideTags ? 0 : 1 }}>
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

        {!phone && <ClockPanel ref={clockRef} drill={drill} time={formatClock(clock.seconds)} label={clockLabel} stopped={stopped} progress={props.progress} phone={false} />}
        {!phone && (
          <section ref={boxRef} className={`tb-panel ${phase === "result" || phase === "end" ? "tb-resultbox" : "tb-callbox"}`}
            aria-label={phase === "result" ? "The evidence" : phase === "brief" ? "The drill" : "Your call"}>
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
          <section className="tb-dock" aria-label={phase === "result" ? "The evidence" : phase === "brief" ? "The drill" : "Your call"}>{callPanel}</section>
        </>
      )}
      <div className="sr-only" aria-live="polite">
        {landDone && read ? `Rounds like this went ${read.majority} in ${read.agree} of ${read.of}, from ${read.matches} earlier matches.` : ""}
      </div>
    </div>
  );
}

function ClockPanel({ ref, drill, time, label, stopped, progress, phone }: {
  ref: React.Ref<HTMLElement>; drill: Drill; time: string; label: string; stopped: boolean; progress: Progress; phone: boolean;
}) {
  const s = drill.source;
  const money = (n: number) => n.toLocaleString("en-US");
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
      {!phone && (
        <p className="tb-meta tb-loadout">
          Loadout <span className="num">{money(s.loadout.attack)}</span> v <span className="num">{money(s.loadout.defend)}</span>
        </p>
      )}
      {progress.total > 1 && (
        <div className="tb-progress">
          <span className="tb-progress-label">Round <span className="num">{progress.index + 1}</span> of <span className="num">{progress.total}</span></span>
          <ol aria-label={`Round ${progress.index + 1} of ${progress.total}. Read right so far: ${progress.results.filter(Boolean).length} of ${progress.results.filter((r) => r !== undefined).length}.`}>
            {Array.from({ length: progress.total }, (_, i) => {
              const r = progress.results[i];
              return <li key={i} className={r === true ? "is-right" : r === false ? "is-wrong" : i === progress.index ? "is-now" : ""} />;
            })}
          </ol>
        </div>
      )}
    </section>
  );
}

/** The round landing now: bright, above the real pieces, its five dots pushed apart so none hides. */
function CurrentRound({ cam, positions, pop, phone }: { cam: Cam; positions: XY[]; pop: number; phone: boolean }) {
  const r = phone ? 6 : 9;
  const pts = declutter(positions.map(([x, y]) => project(cam, x, y)), r * 2 + 2, r * 1.5);
  return (
    <g className="is-current" style={{ opacity: pop }}>
      {pts.map(([x, y], k) => <circle key={k} cx={x} cy={y} r={r * (1.6 - 0.6 * pop)} />)}
    </g>
  );
}

/**
 * The dimming, drawn on the floor plane and cut to the slab's own shape, so the
 * black around the table never carries a ring. Spots are in floor units.
 */
const DIM_PX = 1200;
/**
 * The light on the floor. With `zone`, the named sides stay lit and the rest steps back
 * (the quiet side on the result); otherwise soft spots of light on what matters.
 */
function FloorDim({ slab, cam, spots, focus, zone }: {
  slab: string; cam: Cam; spots: { xy: XY; r: number }[]; focus: number; zone?: HTMLCanvasElement | null;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const im = new Image();
    im.onload = () => setImg(im);
    im.src = slab;
  }, [slab]);
  const key = JSON.stringify(spots.map((q) => [q.xy[0].toFixed(3), q.xy[1].toFixed(3), q.r.toFixed(3)]));
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c || !img) return;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, DIM_PX, DIM_PX);
    if (zone) {
      c.imageSmoothingQuality = "high";
      c.drawImage(zone, 0, 0, DIM_PX, DIM_PX);
      c.globalCompositeOperation = "destination-in"; // keep it on the slab only
      c.drawImage(img, 0, 0, DIM_PX, DIM_PX);
      c.globalCompositeOperation = "source-over";
      return;
    }
    c.fillStyle = "rgb(6 7 9 / 0.62)";
    c.fillRect(0, 0, DIM_PX, DIM_PX);
    c.globalCompositeOperation = "destination-in"; // keep it on the slab only
    c.drawImage(img, 0, 0, DIM_PX, DIM_PX);
    c.globalCompositeOperation = "destination-out"; // light where it matters
    for (const q of spots) {
      const [x, y, r] = [q.xy[0] * DIM_PX, q.xy[1] * DIM_PX, q.r * DIM_PX];
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0.25, "rgb(0 0 0 / 1)");
      g.addColorStop(1, "rgb(0 0 0 / 0)");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, key, zone]);
  return (
    <canvas ref={ref} className="tb-floor-dim" width={DIM_PX} height={DIM_PX} aria-hidden="true"
      style={{ left: cam.ox, top: cam.oy, width: cam.K, height: cam.K, opacity: zone ? 1 : focus }} />
  );
}
