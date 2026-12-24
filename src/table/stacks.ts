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
export function slideApart(stacks: Placed[], r: number, th: number, c: number, gap = 4, tall = 3): number[] {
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
  return xs;
}
