// Whether a match has been played to its end on this device.

const PLAYED = "presnap:played";

/** Mark that a match has been played to its end (the library is worth showing from then on). */
export function markPlayed(store: Pick<Storage, "setItem"> = localStorage) {
  try { store.setItem(PLAYED, "1"); } catch { /* storage blocked: the name stays plain */ }
}

export function hasPlayed(store: Pick<Storage, "getItem"> = localStorage): boolean {
  try { return store.getItem(PLAYED) === "1"; } catch { return false; }
}
