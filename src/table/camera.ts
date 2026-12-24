// World space is the map's [0,1] square. A camera maps it to stage pixels,
// optionally tilted like a table seen from a chair (CSS perspective + rotateX,
// reproduced here so flat overlays land exactly on the tilted floor).

export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Rect { x: number; y: number; w: number; h: number }
/** How far up the tilted picture draws each point of the ground, in map widths (pipeline/floor.mjs). */
export interface Lift { n: number; v: Float32Array }
export interface Cam { K: number; ox: number; oy: number; tilt: number; P: number; cx: number; cy: number; lift?: Lift }

/** The tilted picture fades in as the table tilts, full at 20 degrees (src/table/Ground.tsx). */
export const tiltShown = (tilt: number) => Math.max(0, Math.min(1, tilt / 20));

/** The lift at a point, bilinear; 0 off the table. */
export function liftAt(l: Lift, wx: number, wy: number): number {
  if (!(wx >= 0 && wy >= 0 && wx < 1 && wy < 1)) return 0;
  const n = l.n, gx = Math.max(0, Math.min(n - 1.001, wx * n - 0.5)), gy = Math.max(0, Math.min(n - 1.001, wy * n - 0.5));
  const a = gx | 0, b = gy | 0, fx = gx - a, fy = gy - b, k = b * n + a, v = l.v;
  return (v[k] * (1 - fx) + v[k + 1] * fx) * (1 - fy) + (v[k + n] * (1 - fx) + v[k + n + 1] * fx) * fy;
}

/** A point's place on the floor plane once it stands on the ground: up by the lift, as the tilted picture draws it. */
export function standY(c: Cam, wx: number, wy: number): number {
  return c.lift && c.tilt ? wy - liftAt(c.lift, wx, wy) * tiltShown(c.tilt) : wy;
}

export function fit(b: Box, r: Rect, tilt = 0, P = 1800, lift?: Lift): Cam {
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const cos = Math.cos((tilt * Math.PI) / 180);
  const K = Math.min(r.w / bw, r.h / (bh * cos)) * (tilt ? 0.95 : 1);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return { K, ox: cx - ((b.x0 + b.x1) / 2) * K, oy: cy - ((b.y0 + b.y1) / 2) * K, tilt, P, cx, cy, lift };
}

export function lerpCam(a: Cam, b: Cam, f: number): Cam {
  const l = (p: number, q: number) => p + (q - p) * f;
  return { K: l(a.K, b.K), ox: l(a.ox, b.ox), oy: l(a.oy, b.oy), tilt: l(a.tilt, b.tilt), P: b.P, cx: l(a.cx, b.cx), cy: l(a.cy, b.cy), lift: b.lift ?? a.lift };
}

export function project(c: Cam, wx: number, wy: number): [number, number] {
  wy = standY(c, wx, wy); // on the ground, not sunk into it
  const x = c.ox + wx * c.K, y = c.oy + wy * c.K;
  if (!c.tilt) return [x, y];
  const a = (c.tilt * Math.PI) / 180;
  const dx = x - c.cx, dy = y - c.cy;
  const z = dy * Math.sin(a);
  const s = c.P / (c.P - z);
  return [c.cx + dx * s, c.cy + dy * Math.cos(a) * s];
}

/** CSS for the floor wrapper so the floor image matches `project`. */
export function tiltStyle(c: Cam): React.CSSProperties {
  return c.tilt
    ? { transformOrigin: `${c.cx}px ${c.cy}px`, transform: `perspective(${c.P}px) rotateX(${c.tilt}deg)` }
    : {};
}

export function pad(b: Box, p: number): Box {
  return { x0: b.x0 - p, y0: b.y0 - p, x1: b.x1 + p, y1: b.y1 + p };
}

export function boxOf(pts: [number, number][], min = 0): Box {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const grow = (lo: number, hi: number) => {
    const d = Math.max(0, min - (hi - lo)) / 2;
    return [lo - d, hi + d];
  };
  [x0, x1] = grow(x0, x1);
  [y0, y1] = grow(y0, y1);
  return { x0, y0, x1, y1 };
}

/** The point on the map a screen point shows: `project` undone, the lift included (the drawn ground was raised by it). */
export function unproject(c: Cam, X: number, Y: number): [number, number] {
  let x = X, y = Y;
  if (c.tilt) {
    const a = (c.tilt * Math.PI) / 180, Xd = X - c.cx, Yd = Y - c.cy;
    const dy = (Yd * c.P) / (c.P * Math.cos(a) + Yd * Math.sin(a)); // from Yd = dy cos(a) P / (P - dy sin(a))
    const s = c.P / (c.P - dy * Math.sin(a));
    x = c.cx + Xd / s; y = c.cy + dy;
  }
  const wx = (x - c.ox) / c.K, plane = (y - c.oy) / c.K;
  let wy = plane;
  for (let k = 0; k < 6; k++) wy = plane + (wy - standY(c, wx, wy)); // solve plane = standY(wy): wy - standY is the lift drawn there
  return [wx, wy];
}

/**
 * The phone's flat camera: full width less an 8 px edge, unless the map would be taller than `room` (the window
 * less the clock and the bar fixed to the bottom); then as tall as the room, centred. A room under 160 px is ignored.
 */
export function phoneCam(b: Box, w: number, room: number): Cam {
  const K = Math.min((w - 16) / (b.x1 - b.x0), room > 160 ? room / (b.y1 - b.y0) : Infinity);
  return { K, ox: (w - (b.x1 - b.x0) * K) / 2 - b.x0 * K, oy: 4 - b.y0 * K, tilt: 0, P: 900, cx: w / 2, cy: 0 };
}
