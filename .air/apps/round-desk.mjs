// Round desk: an Air app inside WebStorm. A person plays each opening round, marks whether Presnap told it
// truthfully, and hands a bad one to the agent without leaving the IDE.
//
// Air runs this as a stdio MCP server: one JSON-RPC 2.0 message on each line of stdout; logs go to stderr.
// No packages. It reads the built round files (PRESNAP_OUT_DIR, default ../presnap-derived, as the pipeline
// does) and never writes there. Marks are the user's, kept under .awb/genui-apps/round-desk/ (not in git).
//
// A mark never changes which rounds are drills: the drill rule picks them and never looks at the result.
// A mark finds bugs in how a round is shown.
import { createInterface } from "node:readline";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const A2UI = "ui://air/a2ui";
const CATALOG = "https://jetbrains.com/air/genui/v2";
const PLAY = "http://127.0.0.1:5199/?drill=";
const FOCUS = "Cloud9";
// the opening: the three matches Presnap starts with (README), 16 rounds
const OPENING = ["g2-esports-v-mibr-split-2025-05-03", "stay-g2-esports-v-cloud9-ascent-2025-08-17", "nrg-v-cloud9-lotus-2025-08-29"];
const RULE = "A mark never changes which rounds are drills: the rule picks them without looking at the result. A mark finds bugs in how a round is shown.";
const STATES = { fine: "Fine", problem: "Problem" };
const NOT_LOOKED = "Not looked at";

const tools = [
  {
    name: "show",
    description: "Shows Round desk: the rounds to look at, their marks, and the selected round. list is 'opening' (the 16 opening rounds) or 'cloud9' (the 175 rounds Cloud9 defended).",
    inputSchema: { type: "object", properties: { list: { type: "string", enum: ["opening", "cloud9"] } } },
    annotations: { readOnlyHint: true, destructiveHint: false },
    _meta: { ui: { resourceUri: A2UI } },
  },
  {
    name: "pick",
    description: "Selects one round by its id (as the list gives it) and shows its facts.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    annotations: { readOnlyHint: true, destructiveHint: false },
    _meta: { ui: { resourceUri: A2UI } },
  },
  {
    name: "mark",
    description: "The user's verdict on a round: state 'fine' or 'problem', with a short note for a problem. Writes the marks file and moves to the next round not looked at. Marks belong to the user: an agent never calls this on its own.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, state: { type: "string", enum: ["fine", "problem"] }, note: { type: "string" } },
      required: ["state"],
    },
    // it writes a file, and it can replace the user's earlier mark
    annotations: { readOnlyHint: false, destructiveHint: true },
    _meta: { ui: { resourceUri: A2UI } },
  },
  {
    name: "facts",
    description: "Gives one round's facts as JSON, read from its built file, with its mark and where its source match is. Call it after the event round-desk:check.",
    inputSchema: { type: "object", properties: { id: { type: "string" } } },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
];

const INSTRUCTIONS = [
  "Round desk lists Presnap's opening rounds and the rounds Cloud9 defended; the user plays each and marks it Fine or Problem.",
  "Call show to open it. After the event round-desk:check, call facts with the round's id, then compare the built round file it names",
  "with the source match (the GRID series, game and round it names, read as pipeline/build.py does), and answer in the chat:",
  "what the round file says, what the source says, and whether Presnap shows it truthfully. Change no file unless the user asks.",
  "Never call mark yourself: the marks are the user's.",
  RULE,
].join(" ");

const title = (m) => (m ? m[0].toUpperCase() + m.slice(1) : m);
const round1 = (n) => Math.round(n * 10) / 10;
// the app's own clock (src/tape.ts formatClock), so the desk shows the time the round shows
const clock = (seconds) => { const s = Math.ceil(round1(seconds) - 1e-6); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// the app's own sentence for the similar rounds (src/table/reveal.ts readOf): the same majority and tie-break
function likeThis(similar) {
  if (!similar.length) return "No similar earlier rounds.";
  const c = {};
  for (const l of similar) c[l.site] = (c[l.site] ?? 0) + 1;
  const majority = Object.keys(c).sort().reduce((x, y) => (c[y] > c[x] ? y : x));
  const matches = new Set(similar.map((l) => l.series)).size;
  return `Rounds like this went ${majority} in ${c[majority]} of ${similar.length}, from ${matches} earlier ${matches === 1 ? "match" : "matches"}.`;
}

class Refusal { constructor(message, code = -32602) { this.message = message; this.code = code; } }

/** The desk: its data and state, for one project. Exported for the unit tests. */
export function createDesk({ out, stateDir, log = (s) => process.stderr.write(`${s}\n`) }) {
  const derived = resolve(out, "derived");
  const marksFile = resolve(stateDir, "marks.json");
  let notice = "";
  let index = null;
  let list = "opening";
  let sel = null;

  function loadIndex() {
    if (index) return index;
    const f = resolve(derived, "index.json");
    if (!existsSync(f)) return null;
    index = JSON.parse(readFileSync(f, "utf8"));
    return index;
  }

  function rounds(which) {
    const ix = loadIndex();
    if (!ix) return [];
    const byId = new Map(ix.drills.map((d) => [d.id, d]));
    const ids = which === "opening"
      ? OPENING.flatMap((s) => ix.sessions.find((x) => x.id === s)?.drills ?? [])
      : ix.drills.filter((d) => d.defend === FOCUS).map((d) => d.id);
    return ids.map((id) => byId.get(id)).filter(Boolean);
  }

  // only a round id that the index holds, never a path
  function known(id) {
    const ix = loadIndex();
    if (!ix) throw new Refusal("No match data on this machine yet. Run npm run data, then show Round desk again.");
    if (typeof id !== "string" || !ix.drills.some((d) => d.id === id)) throw new Refusal(`There is no round "${id}". Pick one from the list.`);
    return id;
  }

  function readMarks() {
    if (!existsSync(marksFile)) return {};
    try {
      const v = JSON.parse(readFileSync(marksFile, "utf8"));
      if (!v || typeof v !== "object" || typeof v.marks !== "object" || v.marks === null) throw new Error("no marks object");
      return v.marks;
    } catch (e) {
      // never lose the user's marks: keep the unreadable file beside the new one, and say so
      const kept = `marks.broken-${Date.now()}.json`;
      renameSync(marksFile, resolve(stateDir, kept));
      notice = `The marks file could not be read. It is kept as .awb/genui-apps/round-desk/${kept}, and a new one has started.`;
      log(`round-desk: ${e.message}; kept as ${kept}`);
      return {};
    }
  }

  function writeMarks(marks) {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(marksFile, `${JSON.stringify({ version: 1, marks }, null, 2)}\n`);
  }

  function roundFile(id) {
    return JSON.parse(readFileSync(resolve(derived, `drill-${known(id)}.json`), "utf8"));
  }

  /** The selected round, every number from its built file. */
  function facts(id, marks) {
    const d = roundFile(id);
    const s = d.source;
    const stay = d.stay ?? null;
    const attackers = (d.lookAtFreeze ?? []).map((p) => `${p.name} (${p.where})`).join(", ");
    const defenders = Object.entries(d.atStop?.defenders ?? {}).map(([k, v]) => `${k}: ${v.join(", ")}`).join(" · ");
    const mid = d.atStop?.there?.Mid ?? 0;
    const similar = stay
      ? `Earlier rounds like it: someone came in ${stay.all[0]} of ${stay.all[1]}.`
      : likeThis(d.evidence?.lookalikes ?? []);
    const happened = `${d.attack.name} planted ${d.plant.site} with ${clock(d.roundClock - d.plant.t)} left. ${d.outcome.attackersWon ? "Attackers" : "Defenders"} won (${d.outcome.how}).`
      + (stay ? ` ${stay.you.name}, nearest the quiet site, ${stay.did === "died" ? "was killed" : stay.did}.` : "");
    const m = marks[id];
    return {
      id, map: d.mapName, round: s.round, drill: stay ? "Stay or leave" : "Call the site", date: s.date,
      teams: `${d.attack.name} attacking ${d.defend.name}`, score: `${s.score.attack}–${s.score.defend}`,
      freeze: clock(d.roundClock - d.freezeAt), attackers, defenders, mid, similar, happened,
      url: `${PLAY}${id}`, state: m ? STATES[m.state] : NOT_LOOKED, note: m?.note ?? "",
      source: { series: s.series, game: s.game, round: s.round, start: s.start, event: s.event },
      file: `drill-${id}.json`,
    };
  }

  function counts(rows, marks) {
    const looked = rows.filter((r) => marks[r.id]).length;
    const problems = rows.filter((r) => marks[r.id]?.state === "problem").length;
    return `${looked} of ${rows.length} looked at, ${problems} ${problems === 1 ? "problem" : "problems"}`;
  }

  function nextOpen(rows, marks, after) {
    const i = rows.findIndex((r) => r.id === after);
    const order = [...rows.slice(i + 1), ...rows.slice(0, Math.max(0, i + 1))];
    return order.find((r) => !marks[r.id])?.id ?? after;
  }

  function view(dm) {
    const ix = loadIndex();
    if (!ix) {
      const components = [
        { id: "root", component: "Column", gap: "md", children: ["head", "none", "again"] },
        { id: "head", component: "Text", variant: "h3", text: "Round desk" },
        { id: "none", component: "Callout", variant: "info", title: "No match data on this machine yet.", text: "The rounds are built from the GRID data, which never ships with the repo. Run `npm run data`, then show it again." },
        { id: "again", component: "Button", label: "Show again", action: { functionCall: { "@call": "appTool", args: { name: "show" } } } },
      ];
      return { title: "Round desk", messages: [{ version: "1.0", createSurface: { surfaceId: "round-desk", catalogId: CATALOG, components, dataModel: {} } }] };
    }
    const marks = readMarks();
    const rows = rounds(list).map((d) => ({ id: d.id, map: title(d.map), round: d.round, when: `${d.round} · ${day(d.date)}`, drill: d.kind === "stay" ? "Stay or leave" : "Call the site", date: d.date, state: marks[d.id] ? STATES[marks[d.id].state] : NOT_LOOKED }));
    if (!sel || !rows.some((r) => r.id === sel)) sel = rows.find((r) => !marks[r.id])?.id ?? rows[0]?.id ?? null;
    const f = sel ? facts(sel, marks) : null;
    const dataModel = {
      count: counts(rows, marks), notice, list, rows,
      sel: f, note: dm?.note !== undefined && dm?.sel?.id === sel ? dm.note : f?.note ?? "",
      opening: rounds("opening").length, cloud9: rounds("cloud9").length,
    };
    notice = "";
    const pickList = (which) => ({ functionCall: { "@call": "appTool", args: { name: "show", args: { list: which } } } });
    // the id and the note come from the click's own data model (the call's meta), so only the verdict travels
    const markAs = (state) => ({ functionCall: { "@call": "appTool", args: { name: "mark", args: { state } } } });
    const components = [
      { id: "root", component: "Column", gap: "md", children: dataModel.notice ? ["head", "notice", "rule", "lists", "table", "picked"] : ["head", "rule", "lists", "table", "picked"] },
      { id: "head", component: "Row", justify: "spaceBetween", align: "center", children: ["name", "count"] },
      { id: "name", component: "Text", variant: "h3", text: "Round desk" },
      { id: "count", component: "Text", emphasis: "semibold", text: { "@path": "/count" } },
      { id: "notice", component: "Callout", variant: "warning", title: "Marks file reset", text: { "@path": "/notice" } },
      { id: "rule", component: "Text", variant: "caption", tone: "muted", text: RULE },
      { id: "lists", component: "Row", gap: "sm", children: ["l_opening", "l_cloud9"] },
      { id: "l_opening", component: "Button", size: "sm", variant: "secondary", label: { "@call": "formatString", args: { value: "Opening rounds (${/opening})" } }, selected: { "@call": "eq", args: { a: { "@path": "/list" }, b: "opening" } }, action: pickList("opening") },
      { id: "l_cloud9", component: "Button", size: "sm", variant: "secondary", label: { "@call": "formatString", args: { value: "Cloud9 defended (${/cloud9})" } }, selected: { "@call": "eq", args: { a: { "@path": "/list" }, b: "cloud9" } }, action: pickList("cloud9") },
      {
        id: "table", component: "Table", rowKey: "id", pageSize: 16, rows: { "@path": "/rows" },
        columns: [
          { field: "map", label: "Map" }, { field: "when", label: "Round" }, { field: "drill", label: "Drill" },
          { field: "state", label: "State", badges: { [NOT_LOOKED]: "outline", Fine: "success", Problem: "danger" } },
        ],
        rowActions: [{ label: "Open", variant: "borderless", action: { functionCall: { "@call": "appTool", args: { name: "pick", fromEvent: { id: "key" } } } } }],
      },
      { id: "picked", component: "Card", title: { "@call": "formatString", args: { value: "${/sel/map}, round ${/sel/round}: ${/sel/drill}" } }, description: { "@path": "/sel/teams" }, child: "picked_body" },
      { id: "picked_body", component: "Column", gap: "sm", children: ["f_when", "f_att", "f_def", "f_mid", "f_sim", "f_what", "f_state", "play", "note", "verdict"] },
      { id: "f_when", component: "Text", text: { "@call": "formatString", args: { value: "**${/sel/score}** on ${/sel/date}. The tape stops at **${/sel/freeze}**." } } },
      { id: "f_att", component: "Text", text: { "@call": "formatString", args: { value: "Attackers: ${/sel/attackers}" } } },
      { id: "f_def", component: "Text", text: { "@call": "formatString", args: { value: "Defenders: ${/sel/defenders}" } } },
      { id: "f_mid", component: "Text", text: { "@call": "formatString", args: { value: "Attackers in mid: ${/sel/mid}" } } },
      { id: "f_sim", component: "Text", text: { "@path": "/sel/similar" } },
      { id: "f_what", component: "Text", text: { "@call": "formatString", args: { value: "What happened: ${/sel/happened}" } } },
      { id: "f_state", component: "Row", gap: "sm", align: "center", children: ["state_badge", "state_note"] },
      { id: "state_badge", component: "Badge", text: { "@path": "/sel/state" }, variant: { "@call": "ifElse", args: { condition: { "@call": "eq", args: { a: { "@path": "/sel/state" }, b: "Problem" } }, then: "danger", else: { "@call": "ifElse", args: { condition: { "@call": "eq", args: { a: { "@path": "/sel/state" }, b: "Fine" } }, then: "success", else: "outline" } } } } },
      { id: "state_note", component: "Text", tone: "muted", text: { "@path": "/sel/note" } },
      { id: "play", component: "Row", gap: "sm", align: "center", children: ["play_btn", "play_url"] },
      { id: "play_btn", component: "Button", label: "Play it", icon: "play", action: { functionCall: { "@call": "openUrl", args: { url: { "@path": "/sel/url" } } } } },
      { id: "play_url", component: "Text", mono: true, tone: "muted", text: { "@path": "/sel/url" } },
      { id: "note", component: "TextField", label: "Note, for a problem", placeholder: "What looked wrong?", value: { "@path": "/note" } },
      { id: "verdict", component: "Row", gap: "sm", children: ["fine", "problem", "ask"] },
      { id: "fine", component: "Button", label: "Fine", variant: "primary", action: markAs("fine") },
      { id: "problem", component: "Button", label: "Problem", variant: "destructive", action: markAs("problem") },
      {
        id: "ask", component: "Button", label: "Ask the agent", variant: "secondary",
        disabled: { "@call": "neq", args: { a: { "@path": "/sel/state" }, b: "Problem" } },
        action: { event: { name: "round-desk:check", userMessage: { "@call": "formatString", args: { value: "Check round ${/sel/id} against its source match" } }, context: { id: { "@path": "/sel/id" }, note: { "@path": "/sel/note" } } } },
      },
    ];
    // the notice shows only when there is one; an unused component would be unreachable from root
    const used = dataModel.notice ? components : components.filter((c) => c.id !== "notice");
    return { title: "Round desk", messages: [{ version: "1.0", createSurface: { surfaceId: "round-desk", catalogId: CATALOG, components: used, dataModel } }] };
  }

  const summary = (v) => {
    const dm = v.messages[0].createSurface.dataModel;
    return dm.count ? `Round desk: ${dm.count}${dm.sel ? `; selected ${dm.sel.id}` : ""}.` : "Round desk: no match data on this machine yet. Run npm run data.";
  };

  function callTool(name, args, meta) {
    const dm = meta?.["x-air-app"]?.session?.dataModel ?? {};
    if (name === "show") {
      if (args.list !== undefined) {
        if (args.list !== "opening" && args.list !== "cloud9") throw new Refusal("list is 'opening' or 'cloud9'.");
        if (args.list !== list) sel = null;
        list = args.list;
      }
      const v = view(dm);
      return { content: [{ type: "text", text: summary(v) }], structuredContent: v };
    }
    if (name === "pick") {
      sel = known(typeof args.id === "string" ? args.id : undefined);
      if (!rounds(list).some((d) => d.id === sel)) list = rounds("opening").some((d) => d.id === sel) ? "opening" : "cloud9";
      const v = view({});
      return { content: [{ type: "text", text: summary(v) }], structuredContent: v };
    }
    if (name === "mark") {
      const id = known(typeof args.id === "string" ? args.id : dm.sel?.id ?? sel);
      if (!(args.state in STATES)) throw new Refusal("state is 'fine' or 'problem'.");
      const typed = typeof args.note === "string" ? args.note : dm.sel?.id === id && typeof dm.note === "string" ? dm.note : "";
      const note = typed.trim().slice(0, 500);
      const marks = readMarks();
      marks[id] = { state: args.state, ...(args.state === "problem" && note ? { note } : {}), at: new Date().toISOString() };
      writeMarks(marks);
      const rows = rounds(list).some((d) => d.id === id) ? rounds(list) : rounds(rounds("opening").some((d) => d.id === id) ? "opening" : "cloud9");
      sel = nextOpen(rows, marks, id);
      const v = view({});
      return { content: [{ type: "text", text: `Marked ${id} ${STATES[args.state].toLowerCase()}. ${summary(v)}` }], structuredContent: v };
    }
    if (name === "facts") {
      if (!loadIndex()) return { content: [{ type: "text", text: "No match data on this machine yet. Run npm run data." }] };
      const id = known(args.id ?? sel ?? rounds(list)[0]?.id);
      const f = facts(id, readMarks());
      const where = `The built round file is ${f.file} in PRESNAP_OUT_DIR/derived (default ../presnap-derived/derived). The source is GRID series ${f.source.series}, game ${f.source.game}, round ${f.source.round}, in STL_DATA_DIR (default ../stl-hackathon-2026-grid-starter), read as pipeline/build.py does.`;
      return { content: [{ type: "text", text: `${JSON.stringify(f, null, 2)}\n\n${where}\n${RULE}` }] };
    }
    throw new Refusal(`Unknown tool ${name}. The tools are show, pick, mark, facts.`);
  }

  function answer(method, params) {
    switch (method) {
      case "initialize":
        return { protocolVersion: params.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "round-desk", version: "1" }, instructions: INSTRUCTIONS };
      case "ping":
        return {};
      case "tools/list":
        return { tools };
      case "tools/call":
        return callTool(params.name, params.arguments ?? {}, params._meta);
      default:
        throw new Refusal(`Unknown method ${method}.`, -32601);
    }
  }

  /** One line in, one line out (or nothing for a notification). */
  function handle(line) {
    if (line.trim() === "") return null;
    let message;
    try { message = JSON.parse(line); } catch { return { jsonrpc: "2.0", id: null, error: { code: -32700, message: "The line is no JSON." } }; }
    if (typeof message.method !== "string" || message.id === undefined) return null;
    try {
      return { jsonrpc: "2.0", id: message.id, result: answer(message.method, message.params ?? {}) };
    } catch (error) {
      if (!(error instanceof Refusal)) log(error?.stack ?? String(error));
      return { jsonrpc: "2.0", id: message.id, error: { code: error.code ?? -32603, message: error.message ?? String(error) } };
    }
  }

  return { handle, callTool, tools, instructions: INSTRUCTIONS };
}

// run as the app: Air starts it with the project as the working directory
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const desk = createDesk({
    out: resolve(process.env.PRESNAP_OUT_DIR ?? resolve(process.cwd(), "../presnap-derived")),
    stateDir: resolve(process.cwd(), ".awb/genui-apps/round-desk"),
  });
  createInterface({ input: process.stdin }).on("line", (line) => {
    const reply = desk.handle(line);
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
  });
}
