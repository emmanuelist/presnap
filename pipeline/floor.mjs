// Draws each map once as a solid model: node pipeline/floor.mjs <derived dir> <cache dir> [map ...]
// No packages: typed arrays, node:zlib and ./jpeg.mjs.
//
// Each map is a block of stone on a dark table, under one low, warm lamp from the top left. All of it comes
// from match data (pipeline/ground.py writes the inputs):
// - the outline: every cell a player stood on (the same steps as src/table/slab.ts floorMask);
// - the ground: the median height players stood at when they used an ability, per cell; empty cells take
//   their neighbours'; pits and bumps too small to trust are removed; drawn 1.45 times taller than life;
// - paths: every recorded position from 8 s into the round, joined when close in time and runnable; a path
//   that would leave the floor is not drawn. They are the pale worn trails;
// - light: a wide lamp (soft shadows) and the dim room (cool shade in the hollows); a 10 m grid on the table.
// Height is where players stood, so it is the ground, not the map's geometry: where one floor runs above
// another, the picture shows one level.
//
// Writes, per map, into the derived folder:
//   floor-<map>-flat.jpg   seen straight down, for while the tape plays and the phone's flat view
//   floor-<map>-tilt.jpg   drawn for the 24 degree camera, so the sides and drops show
//   floor-<map>-flat.png, floor-<map>-tilt.png   the block's mask, so the dimming stays on the map
// and adds "ground" to map-<map>.json: how far each point is drawn up in the tilted picture (the lift).

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { jpeg } from "./jpeg.mjs";

export const PX = 2400;            // pixels per map side; the main table asks for this much
export const TILT = 24;            // the camera the tilted picture is drawn for (src/table/TableScreen.tsx)
const TAN = Math.tan((TILT * Math.PI) / 180);
const EXAG = 1.45;                 // heights drawn taller than life (docs/METHOD.md says so)
const THICK = 78;                  // the block's thickness at 2400 px
const BG = [10, 11, 13];           // --tb-bg: the table beyond the picture's edge
const LIFT_N = 192, MASK_PX = 1200, QUALITY = 80;
// room around the map on every side, in pixels at PX: the tilt drops a block's base and raises high ground,
// so a map that reaches the edge of its square (Abyss) would otherwise run out of the picture
export const MARGIN = 96;
const FLOOR_MIN = 0.066; // the floor's least brightness (linear): about 2.1:1 on the table, #0a0b0d

// ── the outline: the same steps as src/table/slab.ts floorMask, so labels and the picture agree ──
export function floorMask(grid) {
  const n = grid.n;
  const raw = Uint8Array.from(Buffer.from(grid.data, "base64"));
  const on = Uint8Array.from(raw, (v) => (v > 0 ? 1 : 0));
  const morph = (src, r, dilate) => {
    const dst = new Uint8Array(n * n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let hit = !dilate;
        for (let dj = -r; dj <= r && hit === !dilate; dj++)
          for (let di = -r; di <= r; di++) {
            if (di * di + dj * dj > r * r) continue;
            const a = i + di, b = j + dj;
            const v = a >= 0 && b >= 0 && a < n && b < n ? src[b * n + a] : 0;
            if (dilate && v) { hit = true; break; }
            if (!dilate && !v) { hit = false; break; }
          }
        dst[j * n + i] = hit ? 1 : 0;
      }
    return dst;
  };
  const r2 = Math.round((2 * n) / 192), r1 = Math.max(1, Math.round(n / 192));
  const closed = morph(morph(morph(morph(on, r2, true), r2, false), r1, false), r1, true);
  const label = new Int32Array(n * n).fill(-1);
  const keep = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) {
    if (!closed[k] || label[k] >= 0) continue;
    const stack = [k], comp = [];
    label[k] = k;
    while (stack.length) {
      const c = stack.pop();
      comp.push(c);
      const i = c % n, j = (c / n) | 0;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const q = b * n + a;
        if (closed[q] && label[q] < 0) { label[q] = k; stack.push(q); }
      }
    }
    if (comp.length >= 24 * (n / 192) ** 2) for (const c of comp) keep[c] = 1;
  }
  return { n, keep };
}

// ── fields ──
/** Box blur, edges clamped; three passes are close to a gaussian. */
export function box(src, W, r, passes = 2) {
  if (r < 1) return src;
  let a = src;
  const w = 2 * r + 1;
  for (let p = 0; p < passes; p++)
    for (const [st, ln] of [[1, W], [W, 1]]) {
      const o = new Float32Array(W * W);
      for (let l = 0; l < W; l++) {
        const b = l * ln;
        let s = a[b] * r;
        for (let k = 0; k < r; k++) s += a[b + Math.min(W - 1, k) * st];
        for (let k = 0; k < W; k++) {
          s += a[b + Math.min(W - 1, k + r) * st];
          o[b + k * st] = s / w;
          s -= a[b + Math.max(0, k - r) * st];
        }
      }
      a = o;
    }
  return a;
}
/** A blur over floor pixels only: nothing off the floor leaks in. */
function boxOn(src, inside, W, r) {
  const a = new Float32Array(W * W), m = new Float32Array(W * W);
  for (let k = 0; k < W * W; k++) if (inside[k]) { a[k] = src[k]; m[k] = 1; }
  const A = box(a, W, r), M = box(m, W, r), o = new Float32Array(W * W);
  for (let k = 0; k < W * W; k++) o[k] = M[k] > 1e-3 ? A[k] / M[k] : 0;
  return o;
}
/** g×g values to N×N, bilinear. */
function up(v, g, N) {
  const o = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const gy = Math.min(g - 1.001, Math.max(0, ((y + 0.5) * g) / N - 0.5)), b = gy | 0, fy = gy - b;
    for (let x = 0; x < N; x++) {
      const gx = Math.min(g - 1.001, Math.max(0, ((x + 0.5) * g) / N - 0.5)), a = gx | 0, fx = gx - a, k = b * g + a;
      o[y * N + x] = (v[k] * (1 - fx) + v[k + 1] * fx) * (1 - fy) + (v[k + g] * (1 - fx) + v[k + g + 1] * fx) * fy;
    }
  }
  return o;
}
const hash = (i, j) => { let q = Math.imul(i, 374761393) + Math.imul(j, 668265263); q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, s) {
  const X = x / s, Y = y / s, a = Math.floor(X), b = Math.floor(Y);
  let fx = X - a, fy = Y - b;
  fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy);
  return (hash(a, b) * (1 - fx) + hash(a + 1, b) * fx) * (1 - fy) + (hash(a, b + 1) * (1 - fx) + hash(a + 1, b + 1) * fx) * fy - 0.5;
}
const film = (v) => { v = Math.max(0, v); return Math.min(1, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)); };

// ── the ground ──
const G = 288;
/** Median height per cell where players stood; then neighbours', floor first; then pits and bumps removed. */
export function ground(hts, keep, kn, g = G) {
  const cells = Array.from({ length: g * g }, () => []);
  for (let k = 0; k < hts.length; k += 3) {
    const a = Math.floor(hts[k] * g), b = Math.floor(hts[k + 1] * g);
    if (a >= 0 && b >= 0 && a < g && b < g) cells[b * g + a].push(hts[k + 2]);
  }
  const med = (v) => v.sort((p, q) => p - q)[v.length >> 1];
  const kin = (i, j) => keep[Math.floor(((j + 0.5) * kn) / g) * kn + Math.floor(((i + 0.5) * kn) / g)];
  let h = new Float32Array(g * g).fill(NaN);
  for (let k = 0; k < g * g; k++) if (cells[k].length >= 2) h[k] = med(cells[k]);
  // fill a ring at a time: floor cells from floor cells first, so a narrow drop is not filled from the level beside it
  for (const floorOnly of [true, false])
    for (;;) {
      const add = [];
      for (let j = 0; j < g; j++)
        for (let i = 0; i < g; i++) {
          const k = j * g + i;
          if (!isNaN(h[k]) || (floorOnly && !kin(i, j))) continue;
          const v = [];
          for (let q = -1; q <= 1; q++)
            for (let p = -1; p <= 1; p++) {
              const a = i + p, b = j + q;
              if (a >= 0 && b >= 0 && a < g && b < g && !isNaN(h[b * g + a]) && (!floorOnly || kin(a, b))) v.push(h[b * g + a]);
            }
          if (v.length) add.push([k, med(v)]);
        }
      if (!add.length) break;
      for (const [k, v] of add) h[k] = v;
    }
  for (let k = 0; k < g * g; k++) if (isNaN(h[k])) h[k] = 0;
  const rank = (a, r, f) => {
    const o = new Float32Array(g * g);
    for (let j = 0; j < g; j++)
      for (let i = 0; i < g; i++) {
        const v = [];
        for (let q = -r; q <= r; q++)
          for (let p = -r; p <= r; p++) {
            if (p * p + q * q > r * r + 1) continue;
            const x = i + p, y = j + q;
            if (x >= 0 && y >= 0 && x < g && y < g && kin(x, y)) v.push(a[y * g + x]);
          }
        o[j * g + i] = v.length ? f(v) : a[j * g + i];
      }
    return o;
  };
  const lo = (v) => Math.min(...v), hi = (v) => Math.max(...v);
  for (let k = 0; k < 3; k++) h = rank(h, 2, med);
  h = rank(rank(rank(rank(h, 2, hi), 2, lo), 2, lo), 2, hi); // close then open: pits and bumps under ~2 m go
  return rank(h, 3, med);
}

// ── the model ──
export function drawModel(map, paths, hts, perUnit, N = PX) {
  const U = N / 2400, T = THICK * U, per = perUnit * N; // per: pixels per game unit
  const { n, keep } = floorMask(map.fine ?? map.grid);
  const shape = box(up(Float32Array.from(keep), n, N), N, Math.round(7 * U), 3);
  const inside = new Uint8Array(N * N);
  for (let k = 0; k < N * N; k++) inside[k] = shape[k] > 0.5 ? 1 : 0;

  // height in pixels: the block's thickness plus the ground above its lowest point
  const h = ground(hts, keep, n);
  const kin = (i, j) => keep[Math.floor(((j + 0.5) * n) / G) * n + Math.floor(((i + 0.5) * n) / G)];
  const onFloor = [];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) if (kin(i, j)) onFloor.push(h[j * G + i]);
  onFloor.sort((a, b) => a - b);
  const h0 = onFloor[(onFloor.length * 0.01) | 0], hm = onFloor[onFloor.length >> 1];
  const E = box(up(h, G, N), N, Math.round(4 * U)), S = per * EXAG, zref = T + (hm - h0) * S;
  const H = new Float32Array(N * N);
  let zmax = 0;
  for (let k = 0; k < N * N; k++) { H[k] = inside[k] ? T + Math.max(-40, E[k] - h0) * S : 0; if (H[k] > zmax) zmax = H[k]; }

  // worn trails
  const D = new Float32Array(N * N), sc = N / 65535;
  const sp = (x, y, w) => {
    const a = x | 0, b = y | 0;
    if (a < 0 || b < 0 || a >= N - 1 || b >= N - 1) return;
    const fx = x - a, fy = y - b, q = b * N + a;
    D[q] += w * (1 - fx) * (1 - fy); D[q + 1] += w * fx * (1 - fy); D[q + N] += w * (1 - fx) * fy; D[q + N + 1] += w * fx * fy;
  };
  for (let k = 0; k < paths.length; k += 3) {
    const x = paths[k] * sc, y = paths[k + 1] * sc;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) sp(x + a * 0.9 * U, y + b * 0.9 * U, a || b ? 0.3 : 0.8);
    if (!paths[k + 2] || k < 3) continue;
    const x0 = paths[k - 3] * sc, y0 = paths[k - 2] * sc, m = Math.ceil(Math.hypot(x - x0, y - y0));
    let ok = m > 0;
    for (let t = 0; ok && t <= m; t += 3) if (!inside[Math.round(y0 + ((y - y0) * t) / m) * N + Math.round(x0 + ((x - x0) * t) / m)]) ok = false;
    if (ok) for (let t = 0; t < m; t++) sp(x0 + ((x - x0) * t) / m, y0 + ((y - y0) * t) / m, 0.55);
  }
  const soft = box(D, N, Math.max(1, Math.round(2 * U))), wide = box(D, N, Math.round(14 * U));
  const sample = [];
  for (let k = 0; k < N * N; k += 7) if (inside[k]) sample.push(soft[k]);
  sample.sort((a, b) => a - b);
  const top = sample[(sample.length * 0.985) | 0] || 1;
  const tone = (d) => Math.min(1.2, Math.log1p((d / top) * 9) / Math.log(10));

  // light, once, on the ground at half size: a wide low lamp from the top left (14 rays), and the room (16)
  const M = N >> 1, Hm = new Float32Array(M * M);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) Hm[y * M + x] = H[2 * y * N + 2 * x] / 2;
  const zm = zmax / 2, key = new Float32Array(M * M), amb = new Float32Array(M * M);
  const lamps = [], sky = [];
  for (let k = 0; k < 14; k++) {
    const a = ((222 + (((k * 7) % 14) - 6.5) * 1.5) * Math.PI) / 180, e = Math.tan(((31 + (((k * 5) % 14) - 6.5) * 0.8) * Math.PI) / 180);
    lamps.push([Math.cos(a), Math.sin(a), e]);
  }
  for (let k = 0; k < 16; k++) { const a = (k / 16) * 2 * Math.PI; sky.push([Math.cos(a), Math.sin(a), Math.tan(((k % 2 ? 22 : 48) * Math.PI) / 180)]); }
  const blocked = (x, y, z, [dx, dy, e], far, st) => {
    for (let d = 1.5; d < far; d += st + d * 0.03) {
      const zz = z + d * e;
      if (zz > zm) return false;
      const a = (x + dx * d) | 0, b = (y + dy * d) | 0;
      if (a < 0 || b < 0 || a >= M || b >= M) return false;
      if (Hm[b * M + a] > zz + 0.4) return true;
    }
    return false;
  };
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) {
      const k = y * M + x, z = Hm[k];
      let a = 0, b = 0;
      for (const l of lamps) a += blocked(x, y, z, l, 330 * U, 1.6) ? 0 : 1;
      for (const l of sky) b += blocked(x, y, z, l, 60 * U, 2.2) ? 0 : 1;
      key[k] = a / lamps.length; amb[k] = b / sky.length;
    }
  const K = up(box(key, M, 1), M, N), A = up(box(amb, M, 2), M, N);

  // a fine stone surface that catches the low light
  // the surface's direction comes from a smoother, floor-only height, so a sharp step (stairs, a ledge) reads as
  // a short ramp under the lamp, not a hard dark crack; the drawn height itself stays sharp
  const Hs = boxOn(H, inside, N, Math.round(5 * U)), rough = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      rough[y * N + x] = (noise(x, y, 34 * U) * 3.2 + noise(x, y, 11 * U) * 1.5 + noise(x, y, 4 * U) * 0.8 + noise(x, y, 1.8 * U) * 0.55) * U;
  const L = (() => { const a = (222 * Math.PI) / 180, e = (31 * Math.PI) / 180; return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]; })();
  const grid = 1000 * per; // 10 m

  const views = {}, P = Math.round(MARGIN * U), W = N + 2 * P; // the picture: the map's square and a margin round it
  for (const view of ["flat", "tilt"]) {
    const tan = view === "flat" ? 0 : TAN;
    const rgb = new Uint8Array(W * W * 3), mask = new Uint8Array(W * W);
    for (let Yo = 0; Yo < W; Yo++)
      for (let xo = 0; xo < W; xo++) {
        const x = xo - P, Y = Yo - P, xin = x >= 0 && x < N;
        // look down the camera's own line until it meets the model
        let y = Y, z = 0, wall = false;
        if (tan && xin) {
          const stp = 1 / tan;
          for (z = zmax; ; z -= stp) {
            y = Math.round(Y + (z - zref) * tan);
            if (z <= 0) { z = 0; y = Math.round(Y - zref * tan); break; }
            if (y >= 0 && y < N && H[y * N + x] >= z) { wall = H[y * N + x] - z > 7 * U; break; }
          }
        }
        else if (tan) y = Math.round(Y - zref * tan);
        const q = (Yo * W + xo) * 3, inN = xin && y >= 0 && y < N;
        // off the map's square: the table, lit as at its nearest edge
        const p = Math.max(0, Math.min(N - 1, y)) * N + Math.max(0, Math.min(N - 1, x)), block = inN && (H[p] > 0 || wall);
        const cx = x / N - 0.46, cy = y / N - 0.43, pool = 0.44 + 0.84 * Math.exp(-(cx * cx + cy * cy) / 0.1); // the lamp's pool
        let c, a = 1;
        if (block) {
          if (wall) {
            const f = Math.max(0, Math.min(1, z / Math.max(1, H[p]))), g = 1 + noise(x, z, 5 * U) * 0.22 + noise(x, z, 40 * U) * 0.3;
            const v = (0.01 + 0.034 * f * f) * g * (0.55 + 0.5 * A[p]) * pool;
            c = [v * 0.96, v, v * 1.12];
          } else {
            const e = Math.max(1, Math.round(1.5 * U)), i0 = Math.max(e, Math.min(N - 1 - e, x)), j0 = Math.max(e, Math.min(N - 1 - e, y)), k = j0 * N + i0;
            const near = inside[k - e] && inside[k + e] && inside[k - e * N] && inside[k + e * N];
            const sx = (near ? (Hs[k + e] - Hs[k - e]) / (2 * e) : 0) + (rough[k + e] - rough[k - e]) / (2 * e);
            const sy = (near ? (Hs[k + e * N] - Hs[k - e * N]) / (2 * e) : 0) + (rough[k + e * N] - rough[k - e * N]) / (2 * e);
            const cx2 = Math.max(-0.9, Math.min(0.9, sx)), cy2 = Math.max(-0.9, Math.min(0.9, sy));
            const nl = Math.max(0.12, (-cx2 * L[0] - cy2 * L[1] + L[2]) / Math.sqrt(1 + cx2 * cx2 + cy2 * cy2));
            const f = Math.pow(0.74 * tone(D[p] * 0.45 + soft[p] * 0.55) + 0.26 * Math.min(1, tone(wide[p])), 1.5);
            const al = (0.085 + 0.62 * f * f + 0.1 * f) * (1 + noise(x, y, 60 * U) * 0.28 + noise(x, y, 7 * U) * 0.14);
            // the key light never falls below a third, so the deepest shadow keeps its stone (2:1 on the table)
            const kd = Math.max(0.34, K[p]) * nl * 1.62 * pool, ad = A[p] * A[p] * 0.2 * (0.55 + 0.45 * pool);
            c = [al * (kd * 1.1 + ad * 0.72), al * (kd + ad * 0.86), al * (kd * 0.84 + ad * 1.16)];
            const m2 = Math.round(3 * U);
            if (x > m2 && y > m2 && (!inside[p - m2] || !inside[p - m2 * N])) for (let t = 0; t < 3; t++) c[t] += 0.07 * pool * [1.08, 1, 0.88][t]; // lit front edge
          }
          mask[Yo * W + xo] = 255;
        } else {
          const v = (0.02 + 0.01 * noise(x, y, 3 * U) + 0.008 * noise(x * 0.15, y, 5 * U)) * (K[p] * 1.9 * pool + A[p] * 0.35);
          const md = (v) => Math.abs(((((v + grid / 2) % grid) + grid) % grid) - grid / 2); // the 10 m grid, past the square's edge too
          const ln = Math.min(md(x), md(y)) < 0.8 * U ? 0.01 * K[p] * pool : 0;
          c = [(v + ln) * 1.05, v + ln, (v + ln) * 0.97];
          const edge = Math.min(xo, Yo, W - xo, W - Yo) / (W * 0.12), R = Math.hypot(xo / W - 0.5, Yo / W - 0.5);
          a = Math.max(0, Math.min(1, Math.min(edge, (0.5 - R) / 0.22)));
        }
        const gr = 1 + ((((Math.imul(xo, 73856093) ^ Math.imul(Yo, 19349663)) >>> 0) % 1000) / 1000 - 0.5) * 0.05;
        const o = [0, 1, 2].map((t) => Math.min(1, film(c[t] * 1.15 * gr)));
        if (block && !wall) {
          // the quietest floor in the deepest shadow still stands 2:1 off the table: a soft floor under its brightness,
          // which keeps the order of every tone and hardly touches the lit floor
          const l = 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2], l2 = Math.sqrt(l * l + FLOOR_MIN * FLOOR_MIN), f = l2 / Math.max(l, 1e-6);
          for (let t = 0; t < 3; t++) o[t] = Math.min(1, o[t] * f);
        }
        for (let t = 0; t < 3; t++) rgb[q + t] = Math.round(255 * Math.pow(o[t], 1 / 2.2) * a + BG[t] * (1 - a));
      }
    views[view] = { rgb, mask };
  }

  // the lift: how far up the tilted picture draws each point, in map widths; floor-only average, so a player
  // standing at the very edge takes the edge's height
  const Hl = boxOn(H, inside, N, Math.round(6 * U)), lift = new Float32Array(LIFT_N * LIFT_N);
  for (let j = 0; j < LIFT_N; j++)
    for (let i = 0; i < LIFT_N; i++) {
      const p = Math.floor(((j + 0.5) * N) / LIFT_N) * N + Math.floor(((i + 0.5) * N) / LIFT_N);
      lift[j * LIFT_N + i] = Hl[p] > 0 ? ((Hl[p] - zref) * TAN) / N : 0;
    }
  return { ...views, size: W, margin: P / N, lift, relief: Math.round((zmax - T) / per / EXAG) };
}

// ── files ──
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => {
  const o = Buffer.alloc(12 + data.length);
  o.writeUInt32BE(data.length, 0); o.write(type, 4, "latin1"); data.copy(o, 8);
  o.writeUInt32BE(crc32(o.subarray(4, 8 + data.length)), 8 + data.length);
  return o;
};
/** A mask as a grey-and-alpha PNG, white where the block is. */
export function maskPng(mask, N, out = MASK_PX) {
  const raw = Buffer.alloc((out * 2 + 1) * out), s = N / out;
  for (let y = 0; y < out; y++) {
    raw[y * (out * 2 + 1)] = 0;
    for (let x = 0; x < out; x++) {
      let a = 0;
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) a += mask[Math.floor(y * s + j) * N + Math.floor(x * s + i)];
      const o = y * (out * 2 + 1) + 1 + x * 2;
      raw[o] = 255; raw[o + 1] = Math.round(a / (Math.ceil(s) * Math.ceil(s)));
    }
  }
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(out, 0); ih.writeUInt32BE(out, 4); ih[8] = 8; ih[9] = 4;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [derived, cache, ...only] = process.argv.slice(2);
  const info = JSON.parse(readFileSync(join(cache, "ground.json"), "utf8"));
  for (const name of only.length ? only : Object.keys(info)) {
    const mapFile = join(derived, `map-${name}.json`);
    if (!existsSync(mapFile)) continue;
    const t = Date.now();
    const map = JSON.parse(readFileSync(mapFile, "utf8"));
    const b1 = readFileSync(join(cache, `${name}.paths`)), b2 = readFileSync(join(cache, `${name}.heights`));
    const paths = new Uint16Array(b1.buffer.slice(b1.byteOffset, b1.byteOffset + b1.length));
    const hts = new Float32Array(b2.buffer.slice(b2.byteOffset, b2.byteOffset + b2.length));
    const m = drawModel(map, paths, hts, info[name].perUnit);
    let bytes = 0;
    for (const view of ["flat", "tilt"]) {
      const j = jpeg(m[view].rgb, m.size, m.size, QUALITY), k = maskPng(m[view].mask, m.size, Math.round((MASK_PX * m.size) / PX));
      writeFileSync(join(derived, `floor-${name}-${view}.jpg`), j);
      writeFileSync(join(derived, `floor-${name}-${view}.png`), k);
      bytes = Math.max(bytes, j.length);
    }
    const lift = Int16Array.from(m.lift, (v) => Math.round(v * 1e5));
    // perUnit: map widths per game unit, from the map's own transform; 100 units are a metre
    map.ground = { tilt: TILT, margin: m.margin, perUnit: info[name].perUnit, n: LIFT_N, scale: 1e-5, lift: Buffer.from(lift.buffer).toString("base64"), exaggerated: EXAG, reliefUnits: m.relief };
    writeFileSync(mapFile, JSON.stringify(map));
    console.log(`  floor     ${name.padEnd(9)} ${Math.round(bytes / 1000)} KB, relief ${m.relief} units, ${((Date.now() - t) / 1000).toFixed(0)}s`);
  }
}
