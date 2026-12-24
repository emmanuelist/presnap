import { placeWords, tenths, WORDS, type Finding, type XY } from "../scout/data";

// Rehearse the spots: the night before, each finding becomes a question whose answer is a place on the table.

/** The page's findings, both halves, strongest first: Expect, then the share of rounds, then the count; too early last. */
export function questions(findings: Finding[]): Finding[] {
  const share = (f: Finding) => f.before[0] / Math.max(1, f.before[1]);
  return [...findings].sort((a, b) => (b.expect ?? -1) - (a.expect ?? -1) || share(b) - share(a) || b.before[0] - a.before[0]);
}

/** The verb phrase, split: "puts the smoke wall up" -> verb "puts", object "the smoke wall", after "up". */
function parts(f: Pick<Finding, "ability" | "official">) {
  const phrase = (WORDS[f.ability]?.[0] ?? `uses ${f.official} from`).replace(/ from$/, "");
  const m = /^(\S+)(?: (.+?))?( up)?$/.exec(phrase)!;
  return { verb: m[1], object: m[2] ?? "", after: m[3] ?? "" };
}
/** "puts" -> "put", "flashes" -> "flash", "throws" -> "throw" */
const base = (v: string) => (/(sh|ch|ss|x)es$/.test(v) ? v.slice(0, -2) : v.replace(/s$/, ""));

/** "Where does s0m put the smoke wall up from?" */
export function askWords(f: Pick<Finding, "player" | "ability" | "official">) {
  const { verb, object, after } = parts(f);
  return `Where does ${f.player} ${[base(verb), object].filter(Boolean).join(" ")}${after} from?`;
}

/** "s0m puts it up from A Sewer, 23 of 30 rounds. Expect 7 in 10. Nobody else puts it there." */
export function answerWords(f: Pick<Finding, "player" | "ability" | "official" | "place" | "side" | "before" | "expect" | "others">) {
  const { verb, object, after } = parts(f);
  const it = object ? `${verb} it${after}` : verb;
  const t = tenths(f.expect);
  const out = [
    `${f.player} ${it} from ${placeWords(f.place, f.side)}, ${f.before[0]} of ${f.before[1]} rounds.`,
    t === null ? "Too early to say what to expect." : `Expect ${t} in 10.`,
  ];
  // the same rule as the page's "and nobody else does": none of more than 50 other rounds used the spot
  if (f.others[0] === 0 && f.others[1] > 50) out.push(object ? `Nobody else ${verb} it there.` : `Nobody else ${verb} from there.`);
  return out.join(" ");
}

/** Metres on the ground between two points on the map: perUnit is map widths per game unit, 100 units to a metre. */
export const metres = (a: XY, b: XY, perUnit: number) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / perUnit / 100);

export const SPOT_ON = 5;
export const offWords = (m: number) => (m <= SPOT_ON ? "Spot on" : `${m} m off`);

const NUM = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n: number) => NUM[n] ?? String(n);
/** "You knew one of three." */
export function endWords(hits: number, of: number) {
  if (of === 1) return hits ? "You knew it." : "You didn't know it.";
  if (hits === of) return `You knew all ${word(of)}.`;
  return of <= 10 ? `You knew ${word(hits)} of ${word(of)}.` : `You knew ${hits} of ${of}.`;
}

// guesses stay on this device, per page; a guess list that no longer fits the page's questions is dropped
const KEY = (page: string) => `presnap:find:${page}`;
export function loadGuesses(page: string, n: number, store: Pick<Storage, "getItem"> = localStorage): (XY | null)[] {
  const none = Array<XY | null>(n).fill(null);
  try {
    const v = JSON.parse(store.getItem(KEY(page)) ?? "null");
    if (!Array.isArray(v) || v.length !== n) return none;
    return v.map((g) => (Array.isArray(g) && g.length === 2 && g.every((x) => typeof x === "number") ? (g as XY) : null));
  } catch {
    return none;
  }
}
export function saveGuesses(page: string, guesses: (XY | null)[], store: Pick<Storage, "setItem"> = localStorage) {
  try {
    store.setItem(KEY(page), JSON.stringify(guesses));
  } catch {
    // storage blocked: the rehearsal still plays, it just won't be kept
  }
}
