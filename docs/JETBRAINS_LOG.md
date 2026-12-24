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

---

## 2026-12-24 (afternoon): Split opening drill, three freeze designs

### JetBrains Air
- **Same Air agent session, continued.** In it the agent:
  - followed the new design brief (it replaces `see.md`, which is now gitignored and never committed)
  - made Split, series 2775993, round 19 (G2 v MIBR) the opening drill and rebuilt it through `pipeline/build.py`. Every number the brief gives matched the pipeline: base rate A 30 / B 24 over 54 rounds in 7 matches; nobody A-side → B 9 of 9; someone A-side → A 23 / B 13; look-alikes B 7 of 7; 4 of the 9 from one Sentinels match; score 9–9 on map 3; freeze 28.48 s; B planted at 49.09 s. It also found one fact the brief lacks: 4 of the 7 look-alikes come from one match against Evil Geniuses.
  - added an on-screen small-sample note to the result ("9 rounds is a small sample, and 4 of them come from one match against Sentinels"), computed from the rounds the rule counted
  - played the drill through in a browser at 1440×900, from the brief to the freeze to a wrong call to the result
  - built three candidate freeze screens (Table: tilted slab; Board: straight down with large keys under the map; Close-up: the camera moves in on the five attackers). The variant is chosen with a URL switch (`?freeze=table|board|close`), so the other screens are unchanged.
  - rendered the floor as a lit slab from real player traffic. The pipeline now also exports a finer 384-cell traffic grid for it.
  - added unit tests for the camera maths that keeps the flat name tags on the tilted floor (10 tests pass)
  - screenshotted each variant at 1440×900 and 390×844, compared them side by side with the Praxis reference, then fixed what the comparison showed: floor contrast below 2:1 after dimming, small pieces, a clipped site letter and a pixelated close-up floor, and a dead band in Board's layout
- **Browser:** screenshots came from a Playwright browser, not Air's IDE browser.

### WebStorm
- Hosted the session. WebStorm added `.idea/jsLibraryMappings.xml` (it excludes `node_modules` from indexing); it will be committed with the rest of `.idea/`.

---

## 2026-12-24 (evening): the table becomes the real freeze, and the reveal

### JetBrains Air
- **Same Air agent session, continued.** The user picked **Table** (brief §2b: Table on desktop, Board's flat layout on the phone, Close-up's camera move). In the session the agent:
  - rebuilt the user's trial patch cleanly instead of pasting it, as `src/table/`:
    - `TableScreen.tsx`, one stage for the playing tape, the freeze, the reveal and the round playing out
    - `layout.ts`, pure layout rules
    - `slab.ts` (the floor) and `camera.ts`
    - Board, Close-up and the `?freeze=` / `&jump` review switches are gone.
  - **camera:** straight down while the tape plays, then tilts to the table at the freeze. Measured in the browser: the 24° tilt is reached at about 0.75 s. With reduced motion it cuts straight to the table (full tilt on the first frame), and the reveal shows its end state at once.
  - **every living player fully visible:** the camera fit now checks every position it will have to show (the freeze, the round playing out, the look-alikes and their plants) against the screen edge and the panels, sliding before it shrinks. An in-browser check confirmed no puck off screen, under a panel, under a tag or overlapping another puck. It ran on Split and Ascent at 1440×900 and 390×844: 10 and 9 living players, no problems.
  - **players standing together:** a temporary test drill (outside the repo, deleted afterwards) put five attackers and a defender on one spot. The check failed (overlapping pucks), so the agent wrote a failing unit test first, then fanned tight clusters onto the smallest ring that fits. Browser and tests then passed at both sizes.
  - **site letters on clear floor:** placed by searching the floor mask near each site for a spot wholly on floor, clear of players and of the reveal's plant markers. On Split the B no longer sits across the hole or under a defender. Name tags keep off the letters too.
  - **phone:** flat map at full width with every player inside it; the defender that was cut off at the right edge is now in view. The match details fill the space under the map. The "R" hint is gone, and Rewatch is a 44 px touch target.
  - **small grey text** measured at 6.3–6.5:1 (it was 4.1:1).
  - **the reveal (step 3):** the pipeline now exports each look-alike's real plant position. After the call, the 7 rounds land one at a time: five positions, then a marker at the real plant, with one tick per round. It takes 4.2 s; any key skips it and G replays it. Then "Watch the round" plays the real round to the plant on the table, and the result screen follows.
  - **found in the data:** 24 of G2's 119 Split plants are at one spot to the unit (a corner plant), so stacked markers show a count instead of being scattered. Written up in the README.
  - added `?drill=<id>` to open a drill directly, used to check Ascent
  - 16 unit tests (camera, tag placement, stacking, site letters, tape); typecheck and production build pass
- **Browser:** checks and screenshots used a Playwright browser, not Air's IDE browser.

### Not changed yet
- The brief and result screens keep their old look until the user signs off on the reveal. The result screen's evidence bars are not yet one tick per round.
