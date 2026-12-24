// The reveal's rules, kept apart from the screen so the next drill types
// (a place on the map instead of A or B) can reuse them.

import type { Site } from "../types";

const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn", "OS"]);

/**
 * Does this key press skip an animation? A held key repeats, and holding A or B
 * after the call would otherwise skip the reveal before it starts. A modifier
 * on its own, or a shortcut, is not a request to skip either.
 */
export function skips(e: Pick<KeyboardEvent, "key" | "repeat" | "metaKey" | "ctrlKey" | "altKey">): boolean {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return false;
  return !MODIFIERS.has(e.key);
}

/** Tape speed for the real round after the call: the plant arrives within about `maxWait` seconds. */
export function revealSpeed(freezeAt: number, plantT: number, maxWait = 8, base = 4): number {
  return Math.max(base, Math.ceil((plantT - freezeAt) / maxWait));
}

/** Where the landing stands `ms` into it: rounds land one at a time, each plant after 40% of its slot. */
export function landingAt(ms: number, n: number, totalMs: number) {
  const per = n ? totalMs / n : 0;
  const done = ms >= totalMs;
  const landed = done ? n : ms <= 0 ? 0 : Math.min(n, Math.floor(ms / per) + 1);
  const slot = (i: number) => (per ? Math.max(0, Math.min(1, (ms - i * per) / per)) : 1);
  return {
    landed,
    /** the round landing now, or -1 before the first and once all have landed */
    current: done || landed === 0 ? -1 : landed - 1,
    done,
    /** 0 before round i lands, 1 once its slot is over */
    slot,
    planted: (i: number) => done || slot(i) >= 0.4,
  };
}

export interface Read {
  right: boolean;
  /** the verdict on the table: "Good read. They planted B." */
  headline: string;
  /** the read judged against the footage, not only the result */
  judgement: string;
  majority: Site;
  agree: number;
  of: number;
  /** how many other matches the similar rounds come from */
  matches: number;
}

export function readOf(call: Site, planted: Site, similar: { site: Site; series: string }[]): Read {
  const c: Partial<Record<Site, number>> = {};
  for (const l of similar) c[l.site] = (c[l.site] ?? 0) + 1;
  const majority = (Object.keys(c) as Site[]).sort().reduce((a, b) => ((c[b] ?? 0) > (c[a] ?? 0) ? b : a));
  const agree = c[majority] ?? 0;
  const of = similar.length;
  const right = call === planted;
  const said = `${agree} of the ${of} similar rounds went ${majority}`;
  const judgement = right
    ? majority === planted ? `The footage agreed: ${said}.` : "You beat the footage."
    : majority === call ? `${call} was a fair read: ${said}.`
    : majority === planted ? `The footage said ${planted}: ${said}.`
    : `The footage missed it too: ${said}.`; // three sites: you, they and the footage all differ
  return {
    right,
    headline: `${right ? "Good read. " : ""}They planted ${planted}.`,
    judgement,
    majority,
    agree,
    of,
    matches: new Set(similar.map((l) => l.series)).size,
  };
}
