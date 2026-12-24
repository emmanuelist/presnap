// Your stay-or-leave choices over every match on this device (localStorage), for the chart at
// the end of a match. One entry per round: the first choice counts, as in a session's records.

import type { Group } from "./end";

const KEY = "presnap:stay:you";
export type Mine = Record<string, { stay: boolean; group: Group; session: string }>;

export function loadMine(store: Pick<Storage, "getItem"> = localStorage): Mine {
  try {
    const v = JSON.parse(store.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function addMine(drill: string, entry: Mine[string], store: Pick<Storage, "getItem" | "setItem"> = localStorage): void {
  const all = loadMine(store);
  if (all[drill]) return;
  all[drill] = entry;
  try {
    store.setItem(KEY, JSON.stringify(all));
  } catch {
    // storage full or blocked: the chart shows this match only
  }
}
