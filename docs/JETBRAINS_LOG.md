# JetBrains tools log

A running record of what WebStorm and JetBrains Air were used for while building Presnap, written as it happens for the hackathon's JetBrains bonus. Each entry says what the tool did and how we know. Nothing is claimed that wasn't observed.

**Setup:** WebStorm 2026.3.2 (build 263.9005.87) on macOS, with JetBrains Air running Claude Code as its agent. Air hosts the agent session inside WebStorm. The agent works in the project's terminal and calls the IDE through Air's `air-ide` command.

---

## 2026-12-24 — project start, first drill

### WebStorm
- **Project model.** WebStorm created the project's `.idea/` (a `WEB_MODULE`, `cloud9.iml`, `modules.xml`) when the folder was opened, at 11:29. `.idea/` is committed as evidence. Only per-user files (`workspace.xml`, `shelf/`, usage statistics) are ignored.
- **Host for the session.** Everything below ran inside WebStorm. `air-ide whoami` reported `product: WS`, `build: 263.9005.87`, `agent: claude`, project `/Users/emmanuelist/Documents/hackathons/cloud9`.

### JetBrains Air
- **Agent session.** The whole build ran as one Air agent session (Claude Code as the agent). In that session the agent:
  - checked five name options against GitHub; the user picked **Presnap** in Air's question prompt
  - set up the repo (git, MIT licence, ignore rules that keep GRID data and `internal/` out)
  - copied the 27 G2 feeds and `meta/` tables to a folder beside the project, verified by SHA-256
  - wrote the Python pipeline that streams GRID feeds and builds drills outside the repo
  - found three data problems by measurement, not assumption (see README, "Data caveats"):
    - the first seconds after barrier drop are unreliable
    - long buy phases can misplace the round start
    - a candidate round against Cloud9 was an outlier (its 15 look-alikes went A 13 times), so it was dropped as a drill
  - built the React drill UI and rendered it at desktop (1440×900) and phone (390×844) sizes. It played both the right and the wrong call through to the result, and fixed what the screenshots showed: a doubled clock, wasted map space, colliding names, trail clutter.
- **How we know:** the `air-ide whoami` output above. The session's prompts and tool calls live in Air's session history.

### Not yet used, worth trying next
- Air's **IDE browser** (`air-ide` browser pages) for checking the running app inside the IDE. This session used a separate Playwright browser for screenshots.
- WebStorm's **run configurations** for `npm run data` / `npm run dev`, and its **test runner** for `vitest`.
- **Junie**, if a second agent is useful for review.

### Done by the user in the IDE
- Opened the project in WebStorm (creating `.idea/`) and started the Air session.
- *(Add anything else done by hand: inspections, refactors, debugging.)*
