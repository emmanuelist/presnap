import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { deathTime, formatClock, positionAt, trailUntil } from "../tape";
import { isStay, type AnyDrill, type Drill, type MapData, type Site, type XY } from "../types";
import { boxOf, fit, lerpCam, pad, phoneCam, project, standY, tiltShown, tiltStyle, type Box, type Cam, type Lift, type Rect } from "./camera";
import type { RoundRecord } from "../session";
import { shortTeam } from "../teams";
import { declutter, inMapOrder, overlaps, placeTags, type Rect2 } from "./layout";
import { agentName, cap, NextPanel, ResultPanel, StartPanel, useFocus, Verdict, type Method } from "./panels";
import { landingAt, readOf, skips } from "./reveal";
import { floorMaskUrl, liftOf, pictureBox, viewFor } from "./slab";
import { Ground } from "./Ground";
import { slideApart, stackChips, STACK_NEAR, type ChipIn } from "./stacks";
import { ChipStacks, type PlacedStack } from "./Chips";
import { zoneCanvas } from "./zones";
import { zoneLabelSpot } from "./zoneLabel";
import { StayAsk, StayLand, StayResultPanel, StayStartPanel } from "../stay/StayPanels";
import { didWord } from "../stay/story";
import { clock as spokenClock } from "../end/story";
import { floorBox, textW, useSize } from "./measure";
import "./table.css";
import { Nav } from "../nav";

// The tactics table: one stage for the whole drill. The start, the playing
// tape, the freeze, the round playing on, the verdict, the rewind, the similar
// rounds landing, and the result. On desktop the camera looks straight down
// while the tape plays, then tilts to the table at the freeze.

export type TablePhase = "brief" | "rolling" | "call" | "reveal" | "verdict" | "rewind" | "landing" | "result";

/** Where the player is in the session: one tick per round, filled if read right. */
export interface Progress {
  index: number;
  total: number;
  /** per round played so far: true read right, false not (stay or leave: true once played) */
  results: (boolean | undefined)[];
  /** a stay-or-leave session: no round is read wrong */
  stay?: boolean;
  /** this round opens on its own after a moment (every round but a session's first) */
  auto: boolean;
  last: boolean;
  records: RoundRecord[];
  /** drill id -> label for the end list */
  labels: Record<string, { round: number; score: string; map: string; opponent: string }>;
}

interface Props {
  /** call the site, or (with `stay`) stay or leave */
  drill: AnyDrill;
  map: MapData;
  phase: TablePhase;
  t: number;
  clock: { kind: "round" | "spike"; seconds: number };
  playing: boolean;
  speed: number;
  call: Site | null;
  /** stay or leave: true stay, false leave, null not yet */
  choice: boolean | null;
  revealUntil: number;
  onCall: (s: Site) => void;
  onChoose: (stay: boolean) => void;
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
/** On a phone, the bar fixed to the bottom while the tape plays and at the call (table.css: .is-phone .tb-dock). */
const PHONE_BAR = 166;
const PRESS_MS = 130; // let the key travel before the screen changes
const CAMERA_MS = 800; // playing view -> table, under a second
const TILT = 24;
const LAND_TOTAL_MS = 4200; // every similar round lands inside this (brief: under 5 s)
const PHONE_MAX = 700;

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (f: number) => (f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2);

const inflate = (r: Rect2, m: number): Rect2 => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });

/**
 * Fit `box` into `rect`, then shrink about the rect's centre until every point
 * lands on screen and clear of the panels. This is the "every living player is
 * fully visible" rule, applied to every position the camera will have to show.
 */
function fitVisible(box: Box, rect: Rect, tilt: number, P: number, pts: XY[], size: { w: number; h: number }, panels: Rect2[], margin: number, lift?: Lift): Cam {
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
      const cam = fit(box, { ...r, x: r.x + dx, y: r.y + dy }, tilt, P, lift);
      if (visible(cam)) return cam;
    }
  }
  return fit(box, rect, tilt, P, lift);
}

interface Piece { id: string; name: string; agent: string | null; side: "attack" | "defend"; at: XY; trail: XY[] }

export function TableScreen(props: Props) {
  const { drill, map, phase, t, clock, call } = props;
  const [stageRef, size] = useSize<HTMLDivElement>();
  const phone = size.w > 0 && size.w < PHONE_MAX;
  // a phone's window: the map leaves room for the bar fixed to the bottom (the call and its keys)
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => { const on = () => setVh(window.innerHeight); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);
  const lift = useMemo(() => liftOf(map), [map]);
  const fbox = useMemo(() => pad(floorBox(map), 0.01), [map]);
  // stay or leave asks about one quiet side; it has no similar rounds
  const sd = isStay(drill) ? drill : null;
  const looks = useMemo(() => (isStay(drill) ? [] : drill.evidence.lookalikes), [drill]);
  const you = sd?.stay.you.id ?? null;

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
  }, [size, phone, stageRef, phase === "result"]);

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
      // full width, unless the map would run under the bottom bar: then as tall as the room left, centred
      const clockBottom = clockRef.current ? clockRef.current.getBoundingClientRect().bottom + window.scrollY : 140;
      const room = vh - clockBottom - PHONE_BAR - 8;
      const cam = phoneCam(b, w, room);
      return { play: cam, table: cam, result: cam, box: b };
    }
    // the panels are measured; players keep clear of them, the floor may pass under a corner
    const play = fitVisible(fbox, { x: 20, y: 20, w: w - 40, h: h - 40 }, 0, 1100, positions.play, size, panels, margin);
    if (phase === "result") {
      // the evidence column takes the right of the screen; the table holds the whole round
      // (stay or leave rewinds to the stop: the freeze and the plant)
      const result = fitVisible(fbox, { x: 10, y: 14, w: w - 430, h: h + 34 }, TILT, 1100, sd ? positions.table : positions.result, size, panels, margin, lift);
      return { play, table: result, result, box: fbox };
    }
    const table = fitVisible(fbox, { x: 10, y: 14, w: w - 20, h: h + 34 }, TILT, 1100, positions.table, size, panels, margin, lift);
    return { play, table, result: table, box: fbox };
  }, [size, phone, fbox, everyPos, positions, panels, puckR, phase, sd, lift, vh]);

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

  // ── site letters: one fixed spot per map and site, worked out in the pipeline, the same in
  // every round and every step (a player answers by letter, so it must always mean the same place)
  const sites = useMemo(() => map.sites.filter((s) => s.super === "A" || s.super === "B" || s.super === "C"), [map]);
  const letterPx = cams ? (phone ? 34 : Math.max(52, cams.table.K * 0.07)) : 52;
  const letters = useMemo(() => sites.map((s) => ({ site: s.super as Site, at: s.letter ?? s.at })), [sites]);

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
    () => (landing ? looks.slice(0, plantedCount) : phase === "result" ? looks : []),
    [landing, looks, plantedCount, phase],
  );
  const read = call ? readOf(call, drill.plant.site, looks) : null;

  // ── keyboard: A/B press the key; during the reveal any key skips, G replays
  const [down, setDown] = useState<Site | boolean | null>(null);
  useEffect(() => { if (phase === "call") setDown(null); }, [phase]);
  const press = useCallback((s: Site) => {
    if (down != null) return;
    setDown(s);
    setTimeout(() => props.onCall(s), reduced() ? 0 : PRESS_MS);
  }, [down, props]);
  const choose = useCallback((stay: boolean) => {
    if (down != null) return;
    setDown(stay);
    setTimeout(() => props.onChoose(stay), reduced() ? 0 : PRESS_MS);
  }, [down, props]);
  const replay = useCallback(() => { setLandMs(0); setLandRun((n) => n + 1); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // a held key repeats; a held A or B must not skip what follows the call
      if (!skips(e)) return;
      const k = e.key.toLowerCase();
      if (phase === "call" && sd && (k === "s" || k === "l")) {
        e.stopImmediatePropagation();
        choose(k === "s");
      } else if (phase === "call" && !sd && keyOrder.includes(k.toUpperCase() as Site)) {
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
  }, [phase, press, choose, replay, landDone, skipLanding, props, keyOrder, sd]);

  const afterCall = phase === "reveal" || phase === "verdict" || phase === "rewind";
  // ── chips: each similar round drops an ivory chip where its spike went down; the real
  // plant is an orange chip on top. Chips that land close together share a stack.
  const plantShown = landing || phase === "result" || (afterCall && (phase === "rewind" || t >= drill.plant.t));
  const chipR = cam ? Math.min(12, Math.max(phone ? 5.5 : 7, cam.K * STACK_NEAR)) : 8;
  const chipTh = phone ? 3 : 4;
  const chipC = cam ? Math.cos((cam.tilt * Math.PI) / 180) : 1;
  const stacks = useMemo<PlacedStack[]>(() => {
    if (!cam) return [];
    const chips: ChipIn[] = [
      ...(plantShown ? [{ key: "real", at: drill.plant.at, real: true, order: looks.length }] : []),
      ...plantsShown.map((l, i) => ({ key: `look-${i}`, at: l.plant.at, real: false, order: i })),
    ];
    const st = stackChips(chips).map((q) => { const [x, y] = project(cam, q.at[0], q.at[1]); return { key: q.key, x, y, chips: q.chips }; });
    const xs = slideApart(st.map((q) => ({ x: q.x, y: q.y, n: q.chips.length })), chipR, chipTh, chipC);
    return st.map((q, i) => ({ ...q, x: xs[i] }));
  }, [cam, plantShown, plantsShown, drill, looks.length, chipR, chipTh, chipC]);
  // each stack and its count, as a box the name tags keep off
  const chipFont = `700 ${phone ? 17 : 24}px "IBM Plex Sans Condensed"`;
  // the stay answer names the plant: "planted, 0:05 left"
  // seconds left as the sentences say them (rounded), not as the running clock shows them
  const plantText = sd && phase === "result" && !phone ? `planted, ${spokenClock(drill.roundClock - drill.plant.t)} left` : null;
  const plantLabel = useMemo(() => {
    const q = stacks.find((x) => x.chips.some((c) => c.real));
    if (!plantText || !q) return null;
    const w = textW(plantText, `600 14px "IBM Plex Sans Condensed"`) + 8;
    const y = q.y - q.chips.length * chipTh - chipR * chipC - 10;
    return { x: q.x, y, box: { x0: q.x - w / 2, y0: y - 15, x1: q.x + w / 2, y1: y + 4 } };
  }, [plantText, stacks, chipTh, chipR, chipC]);
  const plantBoxes = useMemo<Rect2[]>(() => [...(plantLabel ? [plantLabel.box] : []), ...stacks.map((q) => ({
    // the count may sit on either side of the stack (Chips.tsx), so keep both clear
    x0: q.x - chipR - 2 - (q.chips.length > 1 ? 4 + textW(String(q.chips.length), chipFont) : 0), y0: q.y - q.chips.length * chipTh - chipR * chipC - (q.chips.length > 1 ? (phone ? 9 : 12) : 2),
    x1: q.x + chipR + 2 + (q.chips.length > 1 ? 4 + textW(String(q.chips.length), chipFont) : 0), y1: q.y + chipR * chipC + 2,
  }))], [stacks, chipR, chipTh, chipC, chipFont, phone, plantLabel]);

  // ── tags on the attackers, clear of each other, every puck, and the panels
  const nameFont = `600 ${phone ? 12 : 15}px "IBM Plex Sans Condensed"`;
  const agentFont = `400 ${phone ? 11 : 12}px "IBM Plex Sans Condensed"`;
  const attackers = pieces.filter((p) => p.side === "attack");
  // stay or leave: before the call you are a solid blue piece; after it, the real player again
  const asking = phase === "brief" || phase === "rolling" || phase === "call";
  const youSolid = !!sd && asking;
  const answer = !!sd && phase === "result";
  // in the answer, the attackers in mid stay bright and the others fade
  const inMid = useMemo(() => new Set(drill.players
    .filter((p) => drill.lookAtFreeze.some((l) => l.name === p.name && l.where.startsWith("Mid "))).map((p) => p.id)), [drill]);
  const tagText = useCallback((p: Piece) => p.id === you && sd
    ? { name: asking ? `${p.name}, you` : p.name, sub: answer ? cap(didWord(sd)) : agentName(p.agent), you: true }
    : { name: p.name, sub: agentName(p.agent), you: false }, [you, sd, asking, answer]);
  const tagged = useMemo(() => {
    // on a phone the question is where they are, not who: only your own piece is named
    const list = answer ? attackers.filter((p) => inMid.has(p.id)) : phone && sd && asking ? [] : attackers;
    const g = you ? pieces.find((p) => p.id === you) : undefined;
    return g ? [...list, g] : list;
  }, [answer, asking, attackers, inMid, phone, pieces, sd, you]);
  const tags = useMemo(() => {
    if (!cam) return [];
    const pucks: Rect2[] = [...screen.values()].map(([x, y]) => inflate({ x0: x, y0: y, x1: x, y1: y }, puckR + 1));
    const anchors = tagged.map((p) => {
      const [x, y] = screen.get(p.id)!;
      const tx = tagText(p);
      const w = Math.max(textW(tx.name, nameFont), textW(tx.sub, agentFont)) + 16;
      return { id: p.id, x, y, w, h: phone ? 32 : 38 };
    });
    const letterBoxes = letters.map((l) => {
      const [x, y] = project(cam, l.at[0], l.at[1]);
      return { x0: x - letterPx * 0.4, y0: y - letterPx * 0.5, x1: x + letterPx * 0.4, y1: y + letterPx * 0.5 };
    });
    return placeTags(anchors, [...pucks, ...letterBoxes, ...plantBoxes.map((b) => inflate(b, 3)), ...panels.map((p) => inflate(p, 6))], size, puckR + 6);
  }, [cam, screen, tagged, tagText, nameFont, agentFont, phone, panels, size, puckR, letters, letterPx, plantBoxes]);

  // ── stay answer: mid is labelled with how many attackers were there
  const midFontPx = phone ? 13 : 17;
  const midLabel = useMemo(() => {
    if (!cam || !answer || !sd) return null;
    const text = sd.stay.mid ? `${sd.stay.mid} in mid` : "Nobody in mid";
    const w = textW(text, `600 ${midFontPx}px "IBM Plex Sans Condensed"`) + 10, h = midFontPx + 8;
    const avoid: Rect2[] = [
      ...[...screen.values()].map(([x, y]) => inflate({ x0: x, y0: y, x1: x, y1: y }, puckR + 4)),
      ...tags.map((g) => inflate({ x0: g.x, y0: g.y, x1: g.x + g.w, y1: g.y + g.h }, 4)),
      ...plantBoxes, ...panels.map((q) => inflate(q, 6)),
    ];
    const at = zoneLabelSpot(map, cam, "Mid", w, h, avoid, size);
    return at ? { n: sd.stay.mid, x: at[0], y: at[1] } : null;
  }, [cam, answer, sd, screen, tags, plantBoxes, panels, map, size, puckR, midFontPx]);

  // ── callouts: quieter than names, and they step aside for anything that matters
  const calloutFont = `400 ${phone ? 10 : 13}px "IBM Plex Sans Condensed"`;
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
      ...(midLabel ? [{ x0: midLabel.x - 50, y0: midLabel.y - 14, x1: midLabel.x + 50, y1: midLabel.y + 14 }] : []),
    ];
    const out: { text: string; x: number; y: number }[] = [];
    for (const c of map.callouts) {
      if (c.super.endsWith("Side")) continue;
      const text = c.super === "Mid" ? c.region : `${c.super} ${c.region}`;
      const [x, y] = project(cam, c.at[0], c.at[1]);
      const w = textW(text, calloutFont) * 1.03 + 6;
      const b = { x0: x - w / 2, y0: y - 9, x1: x + w / 2, y1: y + 9 };
      if (b.x0 < 0 || b.x1 > size.w || b.y0 < 0 || b.y1 > size.h) continue;
      if (taken.some((q) => overlaps(b, q))) continue;
      taken.push(b);
      out.push({ text, x, y });
    }
    return out;
  }, [cam, tags, screen, letters, letterPx, panels, map, calloutFont, size, puckR, midLabel]);

  // ── light, on the floor only: at the freeze everything but the attackers and the two
  // sites dims; at the verdict, the light falls on the planted site
  const focus = phase === "call" || phase === "verdict" ? 1 : phase === "landing" ? 0.8 : phase === "result" ? 0.6 : 0;
  // while the result is open, the light falls on the quiet side (nobody attacking there at the stop)
  const quietSides = drill.atStop?.quiet ?? [];
  const staySite = sd?.stay.site;
  const quietZone = useMemo(
    () => staySite
      ? (phase === "call" ? zoneCanvas(map, [staySite], 0.62, "Mid") : phase === "result" ? zoneCanvas(map, [staySite], 0.5, "Mid") : null)
      : (phase === "result") && quietSides.length ? zoneCanvas(map, quietSides, 0.55) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phase, map, quietSides.join(), staySite],
  );
  const spots = useMemo(() => {
    if (!cam) return [];
    const r = (phone ? 110 : 250) / cam.K; // floor units
    const hit = letters.find((l) => l.site === drill.plant.site);
    if (phase === "verdict" || phase === "result") return [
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
  const stopped = phase === "call" || phase === "landing" || answer;
  const clockLabel = stopped ? "Tape stopped" : phase === "rewind" ? "Rewinding" : clock.kind === "spike" ? "Spike" : phase === "reveal" ? "Rolling on" : "Round";
  const freezeClock = formatClock(drill.roundClock - drill.freezeAt);
  // the real plant stays marked from the moment it happens until the drill ends
  const answered = phase === "verdict" || phase === "rewind" || landing || phase === "result";
  const planter = drill.players.find((p) => p.id === drill.plant.player)?.name ?? team;
  const current = landing ? looks[land.current] : undefined;
  const quiet = landing || phase === "rewind"; // tags, trails and defenders step back
  // on the phone's result the tags' lines cross over the small map; the panel names the players
  const hideTags = quiet || (phone && (phase === "result"));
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
        : sd ? <StayStartPanel drill={sd} rounds={props.progress.total} onRoll={props.onRoll} phone={phone} />
        : <StartPanel drill={drill as Drill} order={keyOrder} onRoll={props.onRoll} phone={phone} />)}
      {phase === "result" && sd && props.choice != null && (
        <StayResultPanel drill={sd} stay={props.choice} onAgain={props.onAgain} onNext={props.onNext} last={props.progress.last} phone={phone} />
      )}
      {phase === "result" && !sd && read && call && (
        <ResultPanel drill={drill as Drill} call={call} read={read} method={props.method} order={keyOrder}
          onAgain={props.onAgain} onPlayOn={props.onTogglePlay} onNext={props.onNext} last={props.progress.last}
          playing={props.playing} phone={phone} />
      )}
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
      {phase === "call" && sd && (
        <StayAsk drill={sd} down={typeof down === "boolean" ? down : null} onChoose={choose} onRewatch={props.onRewatch} phone={phone} />
      )}
      {afterCall && sd && props.choice != null && (
        <StayLand drill={sd} stay={props.choice} answered={answered}
          note={phase === "rewind"
            ? <>Back to <span className="num">{freezeClock}</span>, where you chose.</>
            : answered
              ? <>{planter} plants with <span className="num">{spokenClock(drill.roundClock - drill.plant.t)}</span> left</>
              : <>The real round, at <span className="num">{props.speed}×</span></>} />
      )}
      {phase === "call" && !sd && (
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
      {afterCall && !sd && (
        <div className="tb-land">
          <p className="tb-eyebrow tb-called">{answered && read && <i className={read.right ? "on" : ""} aria-hidden="true" />}You called <b>{call}</b></p>
          {answered && read
            ? <Verdict read={read} planted={drill.plant.site} />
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
                ? <>From <span className="num">{read.matches}</span> earlier matches</> /* whose they were is on the next panel */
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
      {/* the navigation before the tape rolls; never while a round plays, never at the result */}
      {phase === "brief" && <Nav here="rehearse" />}
      {phone && <ClockPanel ref={clockRef} drill={drill} time={formatClock(clock.seconds)} label={clockLabel} stopped={stopped} progress={props.progress} phone />}
      <div className="tb-stage" ref={stageRef}
        // a click on the table moves the reveal on a step, as a key press does
        onClick={afterCall ? (e) => { if (!(e.target as HTMLElement).closest("button")) props.onSkip(); } : undefined}
        style={phone && cams ? { height: Math.ceil(cams.table.oy + cams.box.y1 * cams.table.K + 4) } : undefined}>
        {cam && (
          <>
            <div className="tb-floor" style={tiltStyle(cam)}>
              <Ground map={map} cam={cam} />
              <FloorDim map={map} mask={floorMaskUrl(map, viewFor(cam.tilt))} cam={cam} spots={spots} focus={focus} zone={quietZone} />
              {letters.map((l) => (
                <span key={l.site} className={`tb-site${answered ? (l.site === drill.plant.site ? " is-hit" : " is-out") : sd && phase === "call" && l.site !== sd.stay.site ? " is-out" : ""}`}
                  style={{ left: cam.ox + l.at[0] * cam.K, top: cam.oy + standY(cam, l.at[0], l.at[1]) * cam.K, fontSize: letterPx }}>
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
                {pieces.filter((p) => p.side === "defend" && !(youSolid && p.id === you)).map((p) => {
                  const [x, y] = screen.get(p.id)!;
                  return <circle key={p.id} cx={x} cy={y} r={puckR - 3} opacity={answer && p.id !== you ? 0.45 : 1} />;
                })}
              </g>
              <g className="tb-trails" style={{ opacity: quiet ? 0 : 1 }}>
                {attackers.filter((p) => !answer || inMid.has(p.id)).map((p) => {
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
                    <g key={p.id} transform={`translate(${x} ${y})`} opacity={answer && !inMid.has(p.id) ? 0.35 : 1}>
                      <Puck r={puckR} tilt={cam.tilt} />
                    </g>
                  );
                })}
              </g>
              {youSolid && you && screen.get(you) && (() => {
                const [x, y] = screen.get(you)!;
                return (
                  <g className="tb-pucks tb-you" transform={`translate(${x} ${y})`}>
                    <Puck r={puckR} tilt={cam.tilt} />
                  </g>
                );
              })()}
              {midLabel && (
                <text className="st-mid" x={midLabel.x} y={midLabel.y + midFontPx * 0.35} style={{ fontSize: midFontPx }}>
                  {midLabel.n ? <><tspan className="st-mid-n">{midLabel.n}</tspan> in mid</> : "Nobody in mid"}
                </text>
              )}
              {plantLabel && plantText && <text className="st-plant" x={plantLabel.x} y={plantLabel.y}>{plantText}</text>}
              {(landing || phase === "result") && current && (
                <g className="tb-ghosts">
                  <CurrentRound key={land.current} cam={cam} positions={current.positions} pop={Math.min(1, land.slot(land.current) / 0.2)} phone={phone} />
                </g>
              )}
              <ChipStacks stacks={stacks} r={chipR} th={chipTh} c={chipC} stagger={phase !== "landing"} />
              <g className="tb-tags" style={{ opacity: hideTags ? 0 : 1 }}>
                {tags.map((g) => {
                  const tx = tagText(pieces.find((q) => q.id === g.id)!);
                  return (
                    <g key={g.id} transform={`translate(${g.x} ${g.y})`} className={tx.you ? "is-you" : undefined}>
                      <rect width={g.w} height={g.h} rx={2} />
                      <text className="tb-tag-name" x={8} y={phone ? 14 : 17}>{tx.name}</text>
                      <text className="tb-tag-agent" x={8} y={phone ? 26 : 31}>{tx.sub}</text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </>
        )}

        {!phone && <ClockPanel ref={clockRef} drill={drill} time={formatClock(clock.seconds)} label={clockLabel} stopped={stopped} progress={props.progress} phone={false} />}
        {!phone && (
          <section ref={boxRef} className={`tb-panel ${phase === "result" ? "tb-resultbox" : "tb-callbox"}`}
            aria-label={phase === "result" ? (sd ? "The answer" : "The evidence") : phase === "brief" ? "The drill" : "Your call"}>
            {callPanel}
          </section>
        )}
      </div>

      {phone && (
        <>
          {/* the call first, right under the map; the legend and the event line can go below it */}
          <section className="tb-dock" aria-label={phase === "result" ? (sd ? "The answer" : "The evidence") : phase === "brief" ? "The drill" : "Your call"}>{callPanel}</section>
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
        </>
      )}
      {phase === "brief" && !props.progress.auto && <p className="tb-credit">Match data: GRID. Not endorsed by Riot Games, Cloud9 or JetBrains.</p>}
      <div className="sr-only" aria-live="polite">
        {landDone && read ? `Rounds like this went ${read.majority} in ${read.agree} of ${read.of}, from ${read.matches} earlier matches.` : ""}
      </div>
    </div>
  );
}

function ClockPanel({ ref, drill, time, label, stopped, progress, phone }: {
  ref: React.Ref<HTMLElement>; drill: AnyDrill; time: string; label: string; stopped: boolean; progress: Progress; phone: boolean;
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
          <ol aria-label={progress.stay
            ? `Round ${progress.index + 1} of ${progress.total}. Played so far: ${progress.results.filter((r) => r !== undefined).length}.`
            : `Round ${progress.index + 1} of ${progress.total}. Read right so far: ${progress.results.filter(Boolean).length} of ${progress.results.filter((r) => r !== undefined).length}.`}>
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

/** A player: a disc with a little thickness and a shadow falling to the bottom right, like the model under it;
 *  both grow as the table tilts. */
function Puck({ r, tilt }: { r: number; tilt: number }) {
  const t = tiltShown(tilt);
  return (
    <>
      <ellipse cx={1.5 + 3.5 * t} cy={r * 0.55 + 2.5 * t} rx={r * (1.05 + 0.1 * t)} ry={r * (0.6 + 0.15 * t)} className="tb-contact" filter="url(#tb-contact)" />
      <circle cy={2 + 2.5 * t} r={r} className="tb-puck-side" />
      <circle r={r} className="tb-puck-top" />
    </>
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
function FloorDim({ map, mask, cam, spots, focus, zone }: {
  map: MapData; mask: string; cam: Cam; spots: { xy: XY; r: number }[]; focus: number; zone?: HTMLCanvasElement | null;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    const im = new Image();
    im.onload = () => setImg(im);
    im.src = mask;
  }, [mask]);
  const key = JSON.stringify(spots.map((q) => [q.xy[0].toFixed(3), q.xy[1].toFixed(3), q.r.toFixed(3)]));
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c || !img) return;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, DIM_PX, DIM_PX);
    const { o, u } = pictureBox(map, cam).inner(DIM_PX); // the map's square inside the picture's margin
    if (zone) {
      c.imageSmoothingQuality = "high";
      c.drawImage(zone, o, o, u, u);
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
      const [x, y, r] = [o + q.xy[0] * u, o + q.xy[1] * u, q.r * u];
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
      style={{ ...pictureBox(map, cam).place, opacity: zone ? 1 : focus }} />
  );
}
