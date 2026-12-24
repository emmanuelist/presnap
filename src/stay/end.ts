// The end of a stay-or-leave match, in words and counts (JOB-3, C4). Tested in end.test.ts.
// There are two ways to be wrong, and the end shows both: leaving when they came, and
// staying when nobody did. A round where the real defender died counts for neither.

import { word } from "../end/story";
import type { Cell } from "../types";

export type Group = 0 | 1 | 2;

/** One round of the match: what you chose, what the real defender did, whether they came. */
export interface StayEndRound {
  n: number;
  group: Group;
  /** your choice: true stay */
  stay: boolean;
  came: boolean;
  /** the real defender */
  did: "stayed" | "left" | "died";
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The two counts at the top, for you and for the real team. */
export function tallies(rs: StayEndRound[]) {
  return {
    you: { leftCame: rs.filter((r) => !r.stay && r.came).length, stayedNone: rs.filter((r) => r.stay && !r.came).length },
    real: {
      leftCame: rs.filter((r) => r.did === "left" && r.came).length,
      stayedNone: rs.filter((r) => r.did === "stayed" && !r.came).length,
    },
  };
}

/** [stayed, rounds] in each mid group. */
export function stayedByGroup(rs: { group: Group; stay: boolean }[]): [Cell, Cell, Cell] {
  const out: [Cell, Cell, Cell] = [[0, 0], [0, 0], [0, 0]];
  for (const r of rs) {
    out[r.group][1] += 1;
    out[r.group][0] += r.stay ? 1 : 0;
  }
  return out;
}

/** The headline: the first case that fits. */
export function stayHeadline(rs: StayEndRound[]): string {
  if (rs.length === 1) {
    const r = rs[0];
    return `You ${r.stay ? "stayed" : "left"}. ${r.came ? "They came." : "Nobody came."}`;
  }
  if (rs.every((r) => !r.stay)) return "You left every time.";
  if (rs.every((r) => r.stay)) return "You never left.";
  if (rs.some((r) => !r.stay && r.group === 2 && r.came)) return "They had mid. You left.";
  const by = stayedByGroup(rs).map((c, g) => ({ g, c })).filter((x) => x.c[1] > 0);
  if (by.length >= 2) {
    const empty = by[0].c, full = by[by.length - 1].c;
    if (full[0] / full[1] > empty[0] / empty[1]) return "You looked at mid.";
  }
  const left = rs.filter((r) => !r.stay).length;
  return `${rs.length} quiet sites. You left ${left}.`;
}

/** The caption under a small table: "Round 8 Left. They came." */
export const caption = (r: StayEndRound) => ({ round: `Round ${r.n}`, you: r.stay ? "Stayed." : "Left.", them: r.came ? "They came." : "Nobody came." });

/** "1 of 4": you stayed in this many of the group's rounds */
export const ofWords = (c: Cell) => `${c[0]} of ${c[1]}`;

/** Under the chart, once yours spans more than one match: "You: 19 rounds, 3 matches" */
export function yourSpan(rounds: number, matches: number): string | null {
  return matches > 1 ? `You: ${rounds} rounds, ${matches} matches` : null;
}

export { cap, word };
