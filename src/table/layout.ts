// Pure layout rules for the table: no DOM, so they are unit-tested.

export interface Rect2 { x0: number; y0: number; x1: number; y1: number }
export interface Anchor { id: string; x: number; y: number; w: number; h: number }
export interface Tag { id: string; x: number; y: number; w: number; h: number; px: number; py: number }

export const overlaps = (a: Rect2, b: Rect2) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * Keep every puck visible when players stand together. Pieces closer than
 * `minDist` on screen are pushed apart by at most `maxMove` px; a cluster too
 * tight for that is fanned onto the smallest ring around its shared spot that
 * fits it. Either way the drift is a few dozen px at most, inside the error of
 * GRID's event-timed position samples, and a lone piece never moves.
 */
export function declutter(pts: [number, number][], minDist: number, maxMove: number): [number, number][] {
  const out = pts.map(([x, y]) => [x, y] as [number, number]);
  const n = pts.length;
  const allow = new Array<number>(n).fill(maxMove);

  // clusters: pieces linked by being closer than minDist
  const parent = pts.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < minDist) parent[find(i)] = find(j);
  const groups = new Map<number, number[]>();
  for (let i = 0; i < n; i++) groups.set(find(i), [...(groups.get(find(i)) ?? []), i]);

  for (const g of groups.values()) {
    if (g.length < 3) continue; // pairs separate fine by pushing
    const ring = minDist / (2 * Math.sin(Math.PI / g.length)) + 0.5;
    if (ring <= maxMove) continue;
    const cx = g.reduce((a, i) => a + pts[i][0], 0) / g.length;
    const cy = g.reduce((a, i) => a + pts[i][1], 0) / g.length;
    // keep each piece on its own side of the spot where it has one
    const order = [...g].sort((a, b) => Math.atan2(pts[a][1] - cy, pts[a][0] - cx) - Math.atan2(pts[b][1] - cy, pts[b][0] - cx) || a - b);
    order.forEach((i, k) => {
      const a = -Math.PI / 2 + (k / g.length) * 2 * Math.PI;
      out[i] = [cx + ring * Math.cos(a), cy + ring * Math.sin(a)];
      allow[i] = ring + Math.hypot(pts[i][0] - cx, pts[i][1] - cy) + 0.5;
    });
  }

  for (let it = 0; it < 80; it++) {
    let moved = false;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        let dx = out[j][0] - out[i][0], dy = out[j][1] - out[i][1];
        let d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        if (d < 1e-6) {
          const a = ((i * 7 + j * 13) % 12) * (Math.PI / 6); // identical spots: fixed per-pair direction
          dx = Math.cos(a); dy = Math.sin(a); d = 1;
        }
        const push = (minDist - d) / 2 + 0.01;
        const ux = dx / d, uy = dy / d;
        out[i][0] -= ux * push; out[i][1] -= uy * push;
        out[j][0] += ux * push; out[j][1] += uy * push;
        moved = true;
      }
    out.forEach((p, k) => {
      const ox = p[0] - pts[k][0], oy = p[1] - pts[k][1], m = Math.hypot(ox, oy);
      if (m > allow[k]) { p[0] = pts[k][0] + (ox / m) * allow[k]; p[1] = pts[k][1] + (oy / m) * allow[k]; }
    });
    if (!moved) break;
  }
  return out;
}

/**
 * Attach a tag to each anchor without covering another tag, any blocked box
 * (pucks, panels) or the screen edge. Tries close positions first, then rings
 * further out; the leader line keeps a far tag attached to its piece.
 */
export function placeTags(anchors: Anchor[], blocked: Rect2[], bounds: { w: number; h: number }, gap = 18): Tag[] {
  const taken = [...blocked];
  const out: Tag[] = [];
  for (const a of [...anchors].sort((p, q) => p.y - q.y || p.x - q.x)) {
    const { w, h } = a;
    let placed: Tag | null = null;
    for (let ring = 0; ring < 8 && !placed; ring++) {
      const d = gap + ring * 22;
      const cands: [number, number][] = [
        [d, -h - 4], [d, 6], [-w - d, -h - 4], [-w - d, 6],
        [-w / 2, -h - d], [-w / 2, d], [d, -h / 2], [-w - d, -h / 2],
      ];
      for (const [dx, dy] of cands) {
        const b = { x0: a.x + dx, y0: a.y + dy, x1: a.x + dx + w, y1: a.y + dy + h };
        if (b.x0 < 4 || b.y0 < 4 || b.x1 > bounds.w - 4 || b.y1 > bounds.h - 4) continue;
        if (taken.some((q) => overlaps(b, q))) continue;
        placed = { id: a.id, x: b.x0, y: b.y0, w, h, px: a.x, py: a.y };
        break;
      }
    }
    placed ??= { id: a.id, x: Math.min(a.x + gap, bounds.w - w - 4), y: Math.max(4, a.y - h - 4), w, h, px: a.x, py: a.y };
    taken.push({ x0: placed.x - 3, y0: placed.y - 3, x1: placed.x + w + 3, y1: placed.y + h + 3 });
    out.push(placed);
  }
  return out;
}

/**
 * Put a site letter on clear floor near its site: the whole letter box on the
 * floor, and clear of every player by `avoidR`. World coordinates ([0,1]).
 */
export function placeSiteLetter(
  mask: { n: number; keep: Uint8Array },
  at: [number, number],
  halfW: number,
  halfH: number,
  avoid: ([number, number] | [number, number, number])[], // optional third value: that item's own clearance
  avoidR: number,
  /** kept clear when there is room: if they would push the letter mostly off the floor (a small map on a phone), they give way */
  soft: [number, number, number][] = [],
): [number, number] {
  const first = searchLetter(mask, at, halfW, halfH, [...avoid, ...soft], avoidR);
  if (first.cover >= 0.75 || soft.length === 0) return first.at;
  const players = searchLetter(mask, at, halfW, halfH, avoid, avoidR);
  return players.cover > first.cover + 0.15 ? players.at : first.at;
}

function searchLetter(
  mask: { n: number; keep: Uint8Array },
  at: [number, number],
  halfW: number,
  halfH: number,
  avoid: ([number, number] | [number, number, number])[],
  avoidR: number,
): { at: [number, number]; cover: number } {
  const { n, keep } = mask;
  const floor = (x: number, y: number) => {
    const i = Math.floor(x * n), j = Math.floor(y * n);
    return i >= 0 && j >= 0 && i < n && j < n && keep[j * n + i] === 1;
  };
  // share of the letter box that sits on floor (9x9 samples)
  const cover = (cx: number, cy: number) => {
    let on = 0;
    for (let sy = -1; sy <= 1.001; sy += 0.25)
      for (let sx = -1; sx <= 1.001; sx += 0.25) if (floor(cx + sx * halfW, cy + sy * halfH)) on++;
    return on / 81;
  };
  const clearOfPlayers = (cx: number, cy: number) =>
    avoid.every(([px, py, r = avoidR]) => Math.abs(px - cx) > halfW + r || Math.abs(py - cy) > halfH + r);
  // nearest spot wholly on floor; failing that (small maps on a phone), the spot with
  // the most floor under it. Never on a player, whatever the floor.
  let best: [number, number] | null = null;
  let bestCover = -1;
  // a third of the letter's smaller half-size is fine enough to look at, and keeps the
  // search to a few thousand spots when no spot is wholly on floor (a phone, a tight map)
  const step = Math.max(0.5 / n, Math.min(halfW, halfH) / 3);
  for (let r = 0; r <= 0.25; r += step) {
    const k = Math.max(1, Math.round((2 * Math.PI * r) / step));
    for (let s = 0; s < k; s++) {
      const a = (s / k) * 2 * Math.PI;
      const cx = at[0] + r * Math.cos(a), cy = at[1] + r * Math.sin(a);
      if (!clearOfPlayers(cx, cy)) continue;
      const c = cover(cx, cy);
      if (c === 1) return { at: [cx, cy], cover: 1 };
      if (c > bestCover + 0.05) { bestCover = c; best = [cx, cy]; }
    }
  }
  // no spot wholly on floor: look closer around the best one, at the floor's own resolution
  if (best) {
    const fine = 0.5 / n;
    const [bx, by] = best;
    for (let dy = -step; dy <= step; dy += fine)
      for (let dx = -step; dx <= step; dx += fine) {
        const cx = bx + dx, cy = by + dy;
        if (!clearOfPlayers(cx, cy)) continue;
        const c = cover(cx, cy);
        if (c > bestCover) { bestCover = c; best = [cx, cy]; }
      }
  }
  return { at: best ?? at, cover: bestCover };
}

/** The keys follow the map: sites ordered by where their letters sit on screen, left to right. */
export function inMapOrder<S extends string>(sites: { site: S; x: number }[]): S[] {
  return [...sites].sort((a, b) => a.x - b.x || a.site.localeCompare(b.site)).map((s) => s.site);
}
