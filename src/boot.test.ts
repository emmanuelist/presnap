import { describe, expect, it } from "vitest";
import { FIRST_FONTS, bootPlan, bootScript, takeBoot } from "./boot";

const INDEX = {
  sessions: [{ id: "g2-esports-v-mibr-split-2025-05-03", drills: ["split-2775993-r14", "split-2775993-r16"] }, { id: "other", drills: ["lotus-1-r2"] }],
  drills: [{ id: "split-2775993-r14", map: "split" }, { id: "split-2775993-r16", map: "split" }, { id: "lotus-1-r2", map: "lotus" }],
};

/** Run the built script on a page at this address; what it fetched and which pictures it preloaded. */
function run(search: string, stored: Record<string, string> = {}) {
  const fetched: string[] = [];
  const links: { rel: string; as: string; href: string }[] = [];
  const window: Record<string, unknown> = {};
  const document = {
    createElement: () => ({}) as { rel: string; as: string; href: string },
    head: { appendChild: (l: { rel: string; as: string; href: string }) => links.push(l) },
  };
  const fetch = (path: string) => { fetched.push(path); return Promise.resolve(new Response("{}")); };
  const sessionStorage = { getItem: (k: string) => stored[k] ?? null };
  new Function("window", "document", "location", "fetch", "sessionStorage", "URLSearchParams", bootScript(bootPlan(INDEX)))(
    window, document, { search }, fetch, sessionStorage, URLSearchParams,
  );
  return { fetched, pictures: links.map((l) => `${l.rel} ${l.as} ${l.href}`), window };
}

describe("the demo's boot script", () => {
  it("takes the first round from the index's first session, not a typed name", () => {
    expect(bootPlan(INDEX)).toEqual({ session: "g2-esports-v-mibr-split-2025-05-03", first: "split-2775993-r14", map: "split" });
    expect(() => bootPlan({ sessions: [], drills: [] })).toThrow(/no first round/);
  });
  it("a plain address starts the index, the first round, its map and both flat pictures at once", () => {
    const r = run("");
    expect(r.fetched).toEqual(["/derived/index.json", "/derived/drill-split-2775993-r14.json", "/derived/map-split.json"]);
    expect(r.pictures).toEqual(["preload image /derived/floor-split-flat.jpg", "preload image /derived/floor-split-flat.png"]);
  });
  it("other addresses load no Split files", () => {
    for (const q of ["?scout=nrg.haven.2843069", "?repeats", "?find=nrg.haven.2843069"]) expect(run(q)).toMatchObject({ fetched: [], pictures: [] });
    for (const q of ["?library", "?quiet=lotus-B", "?drill=lotus-1-r2", "?session=other"]) expect(run(q)).toMatchObject({ fetched: ["/derived/index.json"], pictures: [] });
  });
  it("a tab that has played part of the opening match does not start round one again", () => {
    expect(run("", { "presnap:session:g2-esports-v-mibr-split-2025-05-03": "[]" })).toMatchObject({ fetched: ["/derived/index.json"], pictures: [] });
  });
  it("the app takes each answer once, then fetches as usual", async () => {
    const { window } = run("");
    const first = takeBoot("/derived/index.json", window);
    expect(first).toBeInstanceOf(Promise);
    expect(await (await first!).json()).toEqual({});
    expect(takeBoot("/derived/index.json", window)).toBeUndefined();
    expect(takeBoot("/derived/index.json", {})).toBeUndefined();
  });
  it("inlines only the four latin font files the first screen uses", () => {
    const f = (n: string) => FIRST_FONTS.test(`/x/node_modules/@fontsource/ibm-plex-sans-condensed/files/${n}`);
    expect(["ibm-plex-sans-condensed-latin-400-normal.woff2", "ibm-plex-sans-condensed-latin-500-normal.woff2", "ibm-plex-sans-condensed-latin-600-normal.woff2", "ibm-plex-mono-latin-500-normal.woff2"].every(f)).toBe(true);
    expect(["ibm-plex-mono-latin-400-normal.woff2", "ibm-plex-sans-condensed-latin-ext-400-normal.woff2", "ibm-plex-sans-condensed-latin-400-normal.woff"].some(f)).toBe(false);
  });
});
