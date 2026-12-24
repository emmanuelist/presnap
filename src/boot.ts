// The demo's first screen on a far connection: without help the files load in a chain (page, script,
// index.json, the first round, its map, then the pictures), one round trip each. A tiny script of our own
// (CSP script-src 'self') runs before the app and starts what this address will need at once.
// The build (vite.config.ts) writes it with the names filled in from the demo index.
//
// The data it fetches itself and hands to the app (takeBoot), rather than <link rel=preload>: WebKit
// downloaded preloaded JSON a second time when the app asked for it. The pictures are preloads, which
// both engines reuse. The first screen's fonts are inside the demo's CSS (vite.config.ts), so they need none.

export interface BootPlan {
  /** the session a plain address opens (the index's first), its first round, and that round's map */
  session: string;
  first: string;
  map: string;
}

const KEY = "__presnapBoot";

/**
 * The script's source. It decides the page as App.tsx does: library, scout, repeats, find, quiet, else Drills;
 * and a plain address opens the first session at its first round unplayed in this tab (session.ts pickStart).
 */
export function bootScript(p: BootPlan): string {
  const J = JSON.stringify;
  return `(function () {
  var q = new URLSearchParams(location.search), got = window.${KEY} = {};
  function get(path) {
    var r = got[path] = fetch(path);
    r.catch(function () {}); // the app reports a failure when it takes the answer; none before that
  }
  function picture(href) {
    var l = document.createElement("link");
    l.rel = "preload"; l.as = "image"; l.href = href;
    document.head.appendChild(l);
  }
  var drills = !q.has("library") && !q.has("scout") && !q.has("repeats") && !q.has("find") && !q.has("quiet");
  if (drills || q.has("library") || q.has("quiet")) get("/derived/index.json");
  var played = false;
  try { played = !!sessionStorage.getItem(${J(`presnap:session:${p.session}`)}); } catch (e) {}
  if (location.search === "" && !played) {
    get(${J(`/derived/drill-${p.first}.json`)});
    get(${J(`/derived/map-${p.map}.json`)});
    picture(${J(`/derived/floor-${p.map}-flat.jpg`)});
    picture(${J(`/derived/floor-${p.map}-flat.png`)});
  }
})();
`;
}

/** The answer the boot script already asked for, once; after that (or without the script) undefined. */
export function takeBoot(path: string, from: Record<string, unknown> = globalThis as Record<string, unknown>): Promise<Response> | undefined {
  const got = from[KEY] as Record<string, Promise<Response>> | undefined;
  const r = got?.[path];
  if (r) delete got[path];
  return r;
}

/** The plan from the demo index: its first session's first round, and that round's map. */
export function bootPlan(index: { sessions: { id: string; drills: string[] }[]; drills: { id: string; map: string }[] }): BootPlan {
  const s = index.sessions[0];
  const first = s?.drills[0];
  const map = index.drills.find((d) => d.id === first)?.map;
  if (!s || !first || !map) throw new Error("boot: the demo index has no first round");
  return { session: s.id, first, map };
}

/** The font files the first screen uses (measured: sans 400, 500, 600 and mono 500, latin), inlined in the demo CSS. */
export const FIRST_FONTS = /[\\/]ibm-plex-(sans-condensed-latin-(400|500|600)|mono-latin-500)-normal\.woff2$/;
