// The name, quietly. Once a first match has been played on this device it leads to the library.

const PLAYED = "presnap:played";

/** Mark that a match has been played to its end (the library is worth showing from then on). */
export function markPlayed(store: Pick<Storage, "setItem"> = localStorage) {
  try { store.setItem(PLAYED, "1"); } catch { /* storage blocked: the name stays plain */ }
}

export function hasPlayed(store: Pick<Storage, "getItem"> = localStorage): boolean {
  try { return store.getItem(PLAYED) === "1"; } catch { return false; }
}

export function NameMark({ className }: { className: string }) {
  return hasPlayed()
    ? <a className={`${className} is-link`} href="?library" aria-label="Presnap: the library">Presnap</a>
    : <span className={className}>Presnap</span>;
}
