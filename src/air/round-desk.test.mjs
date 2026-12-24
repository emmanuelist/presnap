// Round desk's server (.air/apps/round-desk.mjs), on a small made-up data folder: no match data needed.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDesk } from "../../.air/apps/round-desk.mjs";

const OPENING = ["g2-esports-v-mibr-split-2025-05-03", "stay-g2-esports-v-cloud9-ascent-2025-08-17", "nrg-v-cloud9-lotus-2025-08-29"];

function drillFile(id, stay) {
  return {
    id, mapName: "Split", attack: { name: "Team A" }, defend: { name: stay ? "Cloud9" : "Team B" },
    source: { series: "1", game: 1, round: 7, date: "2025-05-03", start: "2025-05-03T21:00:00Z", event: "Test", score: { attack: 3, defend: 4 } },
    freezeAt: 21.958, roundClock: 100, plant: { t: 54.6, site: "B" }, outcome: { attackersWon: true, how: "detonated" },
    lookAtFreeze: [{ name: "p1", where: "B Lobby" }], atStop: { there: { B: 3, Mid: 2 }, defenders: { A: ["d1"], B: ["d2"] } },
    ...(stay ? { stay: { you: { name: "d1" }, did: "stayed", all: [35, 122] } } : {
      evidence: { lookalikes: [["A", "9"], ["B", "8"], ["B", "8"], ["B", "7"], ["A", "6"], ["B", "5"], ["B", "4"]].map(([site, series]) => ({ site, series })) },
    }),
  };
}

let root, out, stateDir;
function folder(withData = true) {
  root = mkdtempSync(join(tmpdir(), "round-desk-"));
  out = join(root, "derived-root");
  stateDir = join(root, "project", ".awb", "genui-apps", "round-desk");
  if (!withData) return;
  mkdirSync(join(out, "derived"), { recursive: true });
  const drills = [
    { id: "split-1-r1", kind: "call", map: "split", round: 1, date: "2025-05-03", defend: "Team B" },
    { id: "split-1-r2", kind: "call", map: "split", round: 2, date: "2025-05-03", defend: "Team B" },
    { id: "stay-ascent-2-r3", kind: "stay", map: "ascent", round: 3, date: "2025-08-17", defend: "Cloud9" },
    { id: "lotus-3-r4", kind: "call", map: "lotus", round: 4, date: "2025-08-29", defend: "Cloud9" },
    { id: "pearl-4-r5", kind: "call", map: "pearl", round: 5, date: "2025-03-21", defend: "Cloud9" },
  ];
  const sessions = [
    { id: OPENING[0], drills: ["split-1-r1", "split-1-r2"] }, { id: OPENING[1], drills: ["stay-ascent-2-r3"] },
    { id: OPENING[2], drills: ["lotus-3-r4"] }, { id: "other", drills: ["pearl-4-r5"] },
  ];
  writeFileSync(join(out, "derived", "index.json"), JSON.stringify({ drills, sessions }));
  for (const d of drills) writeFileSync(join(out, "derived", `drill-${d.id}.json`), JSON.stringify(drillFile(d.id, d.kind === "stay")));
}
const desk = () => createDesk({ out, stateDir, log: () => {} });
const dm = (r) => r.structuredContent.messages[0].createSurface.dataModel;
// what Air's A2UI check refuses first: a component that root does not reach, or a child that is not there
function reachable(r) {
  const comps = r.structuredContent.messages[0].createSurface.components;
  const byId = new Map(comps.map((c) => [c.id, c]));
  const seen = new Set();
  const walk = (id) => {
    const c = byId.get(id);
    if (!c) throw new Error(`missing child ${id}`);
    if (seen.has(id)) return;
    seen.add(id);
    for (const k of [...(Array.isArray(c.children) ? c.children : []), ...(c.child ? [c.child] : [])]) walk(k);
  };
  walk("root");
  return comps.filter((c) => !seen.has(c.id)).map((c) => c.id);
}
const click = (data) => ({ "x-air-app": { origin: "click", session: { dataModel: data } } });

beforeEach(() => folder());
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("Round desk: the list", () => {
  it("opens on the opening rounds, none looked at, the first selected", () => {
    const r = desk().callTool("show", {}, undefined);
    expect(dm(r).rows.map((x) => x.id)).toEqual(["split-1-r1", "split-1-r2", "stay-ascent-2-r3", "lotus-3-r4"]);
    expect(dm(r).count).toBe("0 of 4 looked at, 0 problems");
    expect(dm(r).sel.id).toBe("split-1-r1");
    expect(r.structuredContent.messages[0].createSurface.components[0].id).toBe("root");
    expect(reachable(r)).toEqual([]);
  });
  it("the second list is every round Cloud9 defended", () => {
    const r = desk().callTool("show", { list: "cloud9" }, undefined);
    expect(dm(r).rows.map((x) => x.id)).toEqual(["stay-ascent-2-r3", "lotus-3-r4", "pearl-4-r5"]);
  });
});

describe("Round desk: picking a round", () => {
  it("shows the round's own numbers from its file", () => {
    const s = dm(desk().callTool("pick", { id: "split-1-r2" }, undefined)).sel;
    expect(s).toMatchObject({ id: "split-1-r2", freeze: "1:18", score: "3–4", mid: 2, drill: "Call the site", state: "Not looked at" });
    expect(s.similar).toBe("Rounds like this went B in 5 of 7, from 6 earlier matches.");
    expect(s.happened).toBe("Team A planted B with 0:46 left. Attackers won (detonated).");
    expect(s.url).toBe("http://127.0.0.1:5199/?drill=split-1-r2");
  });
  it("a stay-or-leave round says who was nearest and what came", () => {
    const s = dm(desk().callTool("pick", { id: "stay-ascent-2-r3" }, undefined)).sel;
    expect(s.similar).toBe("Earlier rounds like it: someone came in 35 of 122.");
    expect(s.happened).toMatch(/d1, nearest the quiet site, stayed\.$/);
  });
});

describe("Round desk: marks", () => {
  it("a mark is saved, the next round not looked at is selected, and a restart keeps it", () => {
    const d = desk();
    d.callTool("show", {}, undefined);
    const r = d.callTool("mark", { state: "problem" }, click({ sel: { id: "split-1-r1" }, note: "  The B count looks off  " }));
    expect(dm(r).count).toBe("1 of 4 looked at, 1 problem");
    expect(dm(r).sel.id).toBe("split-1-r2");
    const saved = JSON.parse(readFileSync(join(stateDir, "marks.json"), "utf8"));
    expect(saved.marks["split-1-r1"]).toMatchObject({ state: "problem", note: "The B count looks off" });
    const again = dm(desk().callTool("show", {}, undefined)); // a new process: the app restarted
    expect(again.count).toBe("1 of 4 looked at, 1 problem");
    expect(again.rows[0].state).toBe("Problem");
    expect(again.sel.id).toBe("split-1-r2");
  });
  it("fine carries no note, and marking skips rounds already looked at", () => {
    const d = desk();
    d.callTool("mark", { id: "split-1-r2", state: "fine", note: "ignored" }, undefined);
    const r = d.callTool("mark", { id: "split-1-r1", state: "fine" }, undefined);
    expect(dm(r).sel.id).toBe("stay-ascent-2-r3");
    expect(JSON.parse(readFileSync(join(stateDir, "marks.json"), "utf8")).marks["split-1-r2"].note).toBeUndefined();
  });
  it("a broken marks file is kept aside, said, and a new one starts", () => {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(join(stateDir, "marks.json"), "{ not json");
    const r = desk().callTool("show", {}, undefined);
    expect(dm(r).notice).toMatch(/could not be read.*marks\.broken-\d+\.json/);
    expect(readdirSync(stateDir).some((f) => /^marks\.broken-\d+\.json$/.test(f))).toBe(true);
    expect(dm(r).count).toBe("0 of 4 looked at, 0 problems");
    expect(reachable(r)).toEqual([]);
    expect(reachable(desk().callTool("show", {}, undefined))).toEqual([]); // and the notice goes once said
  });
});

describe("Round desk: refusals", () => {
  it("a wrong id, or anything like a path, is refused", () => {
    const d = desk();
    expect(() => d.callTool("pick", { id: "nope" }, undefined)).toThrow(/no round "nope"/);
    expect(() => d.callTool("pick", { id: "../../etc/passwd" }, undefined)).toThrow(/no round/);
    expect(() => d.callTool("mark", { id: "split-1-r1", state: "maybe" }, undefined)).toThrow(/fine' or 'problem/);
    expect(existsSync(join(stateDir, "marks.json"))).toBe(false);
  });
  it("with no data on the machine: one clear sentence and the command, not an error", () => {
    rmSync(root, { recursive: true, force: true });
    folder(false);
    const d = desk();
    const r = d.callTool("show", {}, undefined);
    const comps = r.structuredContent.messages[0].createSurface.components;
    expect(comps.find((c) => c.component === "Callout").title).toBe("No match data on this machine yet.");
    expect(r.content[0].text).toMatch(/npm run data/);
    expect(reachable(r)).toEqual([]);
    expect(d.callTool("facts", {}, undefined).content[0].text).toMatch(/npm run data/);
    expect(() => d.callTool("mark", { id: "x", state: "fine" }, undefined)).toThrow(/npm run data/);
  });
});

describe("Round desk: the protocol", () => {
  it("answers initialize, tools/list and calls; ignores notifications; refuses bad JSON", () => {
    const d = desk();
    const init = d.handle(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }));
    expect(init.result.serverInfo.name).toBe("round-desk");
    expect(init.result.instructions).toMatch(/Never call mark yourself/);
    const list = d.handle(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })).result.tools;
    expect(list.map((t) => t.name)).toEqual(["show", "pick", "mark", "facts"]);
    expect(list.find((t) => t.name === "mark").annotations).toEqual({ readOnlyHint: false, destructiveHint: true });
    expect(list.filter((t) => t.annotations.readOnlyHint).map((t) => t.name)).toEqual(["show", "pick", "facts"]);
    expect(d.handle(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }))).toBeNull();
    expect(d.handle("{ nope").error.code).toBe(-32700);
    const bad = d.handle(JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "pick", arguments: { id: "nope" } } }));
    expect(bad.error.code).toBe(-32602);
  });
  it("facts names the round file and the source match, and the rule", () => {
    const t = desk().callTool("facts", { id: "lotus-3-r4" }, undefined).content[0].text;
    expect(t).toMatch(/"file": "drill-lotus-3-r4.json"/);
    expect(t).toMatch(/GRID series 1, game 1, round 7/);
    expect(t).toMatch(/A mark never changes which rounds are drills/);
  });
});
