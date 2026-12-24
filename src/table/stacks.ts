// One chip is one real round. Chips that land close together share a stack, so the
// height of a stack is the count. Ivory chips are earlier rounds; orange chips are the
// match itself and always sit on top.

import type { XY } from "../types";

/** Chips closer than this (in map widths, a chip's radius) share a stack. */
export const STACK_NEAR = 0.018;

export type ChipIn = { key: string; at: XY; real: boolean; order: number };
export type ChipStack = { key: string; at: XY; chips: ChipIn[] };

/** Group chips into stacks, in arrival order; inside a stack, ivory first and orange on top. */
export function stackChips(chips: ChipIn[], near = STACK_NEAR): ChipStack[] {
  const out: ChipStack[] = [];
  for (const c of chips) {
    const s = out.find((q) => Math.hypot(q.at[0] - c.at[0], q.at[1] - c.at[1]) < near);
    if (s) s.chips.push(c);
    else out.push({ key: c.key, at: c.at, chips: [c] });
  }
  for (const s of out) s.chips.sort((a, b) => Number(a.real) - Number(b.real));
  return out;
}

export type Placed = { x: number; y: number; n: number };

/**
 * Tall stacks that would hide each other slide apart sideways until both show.
 * `x, y` is the base of each stack on screen, `n` its chips; a stack rises n·th above
 * its base. Two stacks clash when their columns overlap on screen and one of them is
 * at least `tall` chips high. Returns the new x of each stack.
 */
export function slideApart(stacks: Placed[], r: number, th: number, c: number, gap = 4, tall = 3, limit = Infinity): number[] {
  const xs = stacks.map((s) => s.x);
  const top = (s: Placed) => s.y - s.n * th - r * c;
  const bottom = (s: Placed) => s.y + r * c;
  for (let round = 0; round < 40; round++) {
    let moved = false;
    for (let i = 0; i < stacks.length; i++)
      for (let j = i + 1; j < stacks.length; j++) {
        const a = stacks[i], b = stacks[j];
        if (Math.max(a.n, b.n) < tall) continue;
        if (top(a) > bottom(b) || top(b) > bottom(a)) continue; // no vertical overlap
        const need = 2 * r + gap - Math.abs(xs[i] - xs[j]);
        if (need <= 0.01) continue;
        const w = xs[i] < xs[j] || (xs[i] === xs[j] && i < j) ? 1 : -1;
        xs[i] -= (w * need) / 2;
        xs[j] += (w * need) / 2;
        moved = true;
      }
    if (!moved) break;
  }
  // never far from where the spike went down: at most `limit` chip widths
  return xs.map((x, i) => Math.max(stacks[i].x - 2 * r * limit, Math.min(stacks[i].x + 2 * r * limit, x)));
}


/** Merge distances tried in turn, in map widths, when a table holds too many chips to stack closely. */
const WIDER = [STACK_NEAR, 0.024, 0.03, 0.038, 0.048, 0.06, 0.075];

/**
 * Stacks for a table with many rounds: widen the merge distance until every site has at
 * most `perSite` stacks, but stop before a stack grows past `tallest` chips. Stacks then
 * stand where the spikes went down instead of sliding off the map to show each other.
 */
export function stackMany<T extends ChipIn & { site: string }>(chips: T[], perSite = 5, tallest = 90): ChipStack[] {
  let out = stackChips(chips, WIDER[0]);
  const most = (st: ChipStack[]) => {
    const n = new Map<string, number>();
    for (const s of st) { const q = (s.chips[0] as T).site; n.set(q, (n.get(q) ?? 0) + 1); }
    return Math.max(0, ...n.values());
  };
  for (const near of WIDER.slice(1)) {
    if (most(out) <= perSite) break;
    const next = stackChips(chips, near);
    if (Math.max(0, ...next.map((s) => s.chips.length)) > tallest) break;
    out = next;
  }
  return out;
}
