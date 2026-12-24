// World space is the map's [0,1] square. A camera maps it to stage pixels,
// optionally tilted like a table seen from a chair (CSS perspective + rotateX,
// reproduced here so flat overlays land exactly on the tilted floor).

export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Cam { K: number; ox: number; oy: number; tilt: number; P: number; cx: number; cy: number }

export function fit(b: Box, r: Rect, tilt = 0, P = 1800): Cam {
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const cos = Math.cos((tilt * Math.PI) / 180);
  const K = Math.min(r.w / bw, r.h / (bh * cos)) * (tilt ? 0.95 : 1);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return { K, ox: cx - ((b.x0 + b.x1) / 2) * K, oy: cy - ((b.y0 + b.y1) / 2) * K, tilt, P, cx, cy };
}

export function lerpCam(a: Cam, b: Cam, f: number): Cam {
  const l = (p: number, q: number) => p + (q - p) * f;
  return { K: l(a.K, b.K), ox: l(a.ox, b.ox), oy: l(a.oy, b.oy), tilt: l(a.tilt, b.tilt), P: b.P, cx: l(a.cx, b.cx), cy: l(a.cy, b.cy) };
}

export function project(c: Cam, wx: number, wy: number): [number, number] {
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
