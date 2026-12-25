// "Stay or leave", in words. Every rule here is from the brief (JOB-3, C2 and C3) and tested.
// Never say safe, right, wrong or correct: even with three in mid, a quiet site was planted only
// about a third of the time, so a drill that scored the result would teach "always leave".

import { word } from "../end/story";
import { formatClock } from "../tape";
import { shortTeam } from "../teams";
import type { Cell, StayDrill } from "../types";

export const GROUP_NAMES = ["Mid empty", "One or two in mid", "Three or more in mid"] as const;
/** under this many earlier rounds in this round's row, the count uses every quiet round of the site */
export const ROW_MIN = 10;
/** a row where they came this often or more is a gamble to leave */
export const GAMBLE = 0.2;

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "You're OXY, alone on B", "You're Xeppaa, one of 4 on A" */
export function whoYouAre(d: StayDrill): string {
  const { you, here, site } = d.stay;
  return here <= 1 ? `You're ${you.name}, alone on ${site}` : `You're ${you.name}, one of ${here} on ${site}`;
}

/** "Nobody was in mid.", "One was in mid.", "Three were in mid." */
export function midWords(n: number): string {
  return n === 0 ? "Nobody was in mid." : `${cap(word(n))} ${n === 1 ? "was" : "were"} in mid.`;
}

/** "You left B", "You stayed on B" */
export const yourMove = (stay: boolean, site: string) => (stay ? `You stayed on ${site}` : `You left ${site}`);

/** Whether they came: the spike went down on the quiet site. */
export const came = (d: StayDrill) => d.plant.site === d.stay.site;

/** The one sentence after the count. It weighs the choice by the count, never by what happened. */
export function weigh(stay: boolean, d: StayDrill): string {
  const { byMid, group, all, site, mid } = d.stay;
  const row: Cell = byMid[group];
  if (row[1] < ROW_MIN)
    return `${midWords(mid)} ${site} was quiet ${all[1]} times before this match. They came ${all[0]} ${all[0] === 1 ? "time" : "times"}.`;
  const [hit, of] = row;
  const nobody = `${of - hit} of ${of} times nobody came.`;
  const often = `they came ${hit} ${hit === 1 ? "time" : "times"} in ${of}.`;
  const risky = hit / of >= GAMBLE;
  const s = stay
    ? risky ? `Staying made sense: ${often}` : `Staying was the careful choice: ${nobody}`
    : risky ? `Leaving was a gamble: ${often}` : `Leaving was a fair risk: ${nobody}`;
  return `${midWords(mid)} ${s}`;
}

/**
 * What the real defender did, and how the round went: "OXY stayed. G2 planted B with 0:06 left,
 * and Cloud9 defused it and won the round." A defender who died: "OXY was killed 6 s later."
 */
export function whatHappened(d: StayDrill): string {
  const { you, did } = d.stay;
  const killed = d.kills.find((k) => k.victim === you.id);
  const first = did === "died" && killed
    ? `${you.name} was killed ${Math.max(1, Math.round(killed.t - d.freezeAt))} s later.`
    : `${you.name} ${did === "left" ? "left" : "stayed"}.`;
  const a = shortTeam(d.attack.name), def = shortTeam(d.defend.name);
  const planted = `${a} planted ${d.plant.site} with ${formatClock(Math.max(0, d.roundClock - d.plant.t))} left`;
  const end = d.outcome.attackersWon
    ? ", and won the round."
    : d.outcome.how === "defused" ? `, and ${def} defused it and won the round.` : `, and ${def} won the round.`;
  return `${first} ${planted}${end}`;
}

/** The real defender's tag in the answer: "stayed", "left", "killed" */
export const didWord = (d: StayDrill) => (d.stay.did === "died" ? "killed" : d.stay.did);
