// One navigation, top right, the same place on every page but a round that is playing (JOB-4, D4).

import { DEFAULT_PAGE } from "./scout/data";
import "./nav.css";

const LAST = "presnap:scout:last";

/** The Opponents link opens the last page looked at, else NRG on Haven, the night before 29 August. */
export const lastScout = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
export const rememberScout = (key: string) => { try { localStorage.setItem(LAST, key); } catch { /* storage blocked */ } };

export type Here = "rehearse" | "opponents" | "quiet" | "library";

export function Nav({ here }: { here: Here | null }) {
  const items: [Here, string, string][] = [
    ["rehearse", "Rehearse", "?rehearse"],
    ["opponents", "Opponents", `?scout=${lastScout() ?? DEFAULT_PAGE}`],
    ["quiet", "Quiet sites", "?quiet="],
    ["library", "Library", "?library"],
  ];
  return (
    <nav className="nv" aria-label="Presnap">
      <a className="nv-name" href="/">Presnap</a>
      {items.map(([k, t, href]) => <a key={k} href={href} aria-current={here === k ? "page" : undefined}>{t}</a>)}
    </nav>
  );
}
