# JetBrains tools log

A running record of what WebStorm and JetBrains Air were used for while building Presnap, written as it happens for the hackathon's JetBrains bonus. Each entry says what the tool did and how we know. Nothing is claimed that wasn't observed.

**Setup:** WebStorm 2026.3.2 (build 263.9005.87) on macOS, with JetBrains Air running Claude Code as its agent. Air hosts the agent session inside WebStorm. The agent works in the project's terminal and calls the IDE through Air's `air-ide` command.

---

## 2026-12-24 — project start, first drill

### WebStorm
- **Project model.** WebStorm created the project's `.idea/` (a `WEB_MODULE`, `cloud9.iml`, `modules.xml`) when the folder was opened, at 11:29. `.idea/` is committed as evidence. Only per-user files (`workspace.xml`, `shelf/`, usage statistics) are ignored.
- **Host for the session.** Everything below ran inside WebStorm. `air-ide whoami` reported `product: WS`, `build: 263.9005.87`, `agent: claude`, project: the project folder.

### JetBrains Air
- **Agent session.** The whole build ran as one Air agent session (Claude Code as the agent). In that session the agent:
  - checked five name options against GitHub; the user picked **Presnap** in Air's question prompt
  - set up the repo (git, MIT licence, ignore rules that keep GRID data and `internal/` out)
  - copied the 27 G2 feeds and `meta/` tables to a folder beside the project, verified by SHA-256
  - wrote the Python pipeline that streams GRID feeds and builds drills outside the repo
  - found three data problems by measurement, not assumption (see [docs/METHOD.md](METHOD.md#data-caveats-found-while-building), "Data caveats found while building"):
    - the first seconds after barrier drop are unreliable
    - long buy phases can misplace the round start
    - a candidate round against Cloud9 was an outlier (its 15 look-alikes went A 13 times), so it was dropped as a drill
  - built the React drill UI and rendered it at desktop (1440×900) and phone (390×844) sizes. It played both the right and the wrong call through to the result, and fixed what the screenshots showed: a doubled clock, wasted map space, colliding names, trail clutter.
- **How we know:** the `air-ide whoami` output above. The session's prompts and tool calls live in Air's session history.

### Worth trying next, and what became of it
- Air's **IDE browser**: used from job 1 on for the screens that hold still, where it caught a real bug; the timed checks stayed in Playwright (see below).
- WebStorm's **run configurations**: five, committed in `.idea/runConfigurations/`. Its test runner was not used; the tests ran from the session's terminal.
- **Junie**: not used.

### Done by the user in the IDE
- Opened the project in WebStorm (creating `.idea/`) and started the Air session.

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
  - rebuilt the trial patch cleanly instead of pasting it, as `src/table/`. *(Corrected 24 Dec: this first said "the user's trial patch". The trial patches, the design brief and its reviews came from a second Claude Code session working outside WebStorm, not from the user.)*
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
  - **found in the data:** many Split plants sit at one spot to the unit (a corner plant), so stacked markers show a count instead of being scattered. *(Corrected 24 Dec: this first said "24 of G2's 119 Split plants". 119 is both teams' plants in G2's matches, and 24 of those are within one unit of the spot. G2's own figure is 12 of 65, which is 12 of their 28 on B. Rechecked in the pipeline.)*
  - added `?drill=<id>` to open a drill directly, used to check Ascent
  - 16 unit tests (camera, tag placement, stacking, site letters, tape); typecheck and production build pass
- **Browser:** checks and screenshots used a Playwright browser, not Air's IDE browser.

### Not changed yet
- The brief and result screens keep their old look until the user signs off on the reveal. The result screen's evidence bars are not yet one tick per round.

---

## 2026-12-24 (late afternoon): the drill finished (job 1 of the plan)

The brief and plan for this job came from the second Claude Code session, which writes the briefs in `internal/` and sent this one directly. The work below ran in the same Air session in WebStorm, one local commit per step.

### JetBrains Air and WebStorm: what was used, and what came of it
- **`air-ide tool list --json`** showed four tools: `air_ui`, `air_app`, `air_app_state` and `execute_tool`. Through `execute_tool`, this session reaches only the IDE browser tools of its `ide-browser` skill. WebStorm's problem check was not reachable (`get_file_problems` answered "Tool not found"), so the changed files were checked with `tsc -b` and the tests instead. No IDE inspection results are claimed.
- **Shared run configurations**, committed in `.idea/runConfigurations/`:
  - **Data: build drills** (`npm run data`)
  - **Dev server** (`npm run dev`)
  - **Tests** (Vitest)
  - **Typecheck** (`tsc -b`)

  The agent wrote them as files. Not confirmed yet: that they appear in WebStorm's Run menu (`workspace.xml` does not list them).
- **IDE browser.** Used for the screens that hold still: the start screen at 1440×900, the freeze, and reading the page. It caught a real bug. The new floor-only dimming was an SVG mask, and `ide_browser_run_js` showed it in the DOM at full opacity while the screenshot showed no dimming. Chrome was not drawing a 2400 px PNG as an alpha mask inside the tilted layer, so the dimming became a canvas, which draws. Two limits sent the rest to Playwright:
  - When the IDE browser tab was not the visible tab, `requestAnimationFrame` stopped. The tape never left 1:30, so the timed captures (verdict, rewind, mid-landing) could not be taken there.
  - `ide_browser_run_js` reads the page only through its `page.*` helpers, with no `document`. The geometry check (every player clear of panels, tags, letters and each other) needs the DOM, so it ran in Playwright.

### Step 1: evidence only from earlier matches (pipeline)
- Only matches scheduled before the drill's own match count, by full start time: G2 played Evil Geniuses at 00:00 and MIBR at 21:00 UTC on 3 May 2025.
- The tape now stops on a recorded moment: the attacker sample time nearest 20 s (between 16 and 28 s) at which every living attacker has a sample within 0.75 s.
- Built the six MIBR rounds on Split (14, 16, 17, 19, 22, 23) and Ascent round 12. The pipeline refuses a drill that fails the rule.
- **All seven matched the other session's reference numbers exactly:** stop, score, earlier rounds by site, the A-side clue, the 7 similar rounds and the plant. For example, round 23: stop 19.80 s, A 14 / B 16, nobody on A: B 8 of 8, similar B 7, B at 90.3 s. Round 19: 4 of the 7 are from the Evil Geniuses match.
- **A backtest in the pipeline** scores every testable G2 attack round. Testable means at least 15 earlier rounds from 3 matches, with the plant 8 s or more after the stop. It rebuilt the plan's numbers exactly:
  - all testable rounds: 160 of 269
  - 6 or 7 of 7 agree: 69 of 82
  - 5 or fewer agree: 91 of 187
  - the drill rule: 55 rounds from 17 matches, 49 right
  - G2 v MIBR on Split: 8 of 11

  **Not reproduced:** the "always guess the favourite" baselines (117 of 269, 30 of 55, 3 of 11). The nearest definitions tried gave 119 or 124, 27 or 28, and 3 or 7. They are left out of the app and README until the difference is found.

### Step 2: the reveal, in the new order
- The call rolls the real round on at once. The speed is set so the plant comes within about 8 s; measured call to verdict was 4.8–9.0 s across all seven drills (including the 130 ms key travel and the test harness), where Ascent took 12 before.
- **Verdict:** light on the planted site, its letter orange, the panel's line, held for 2 s. Then a 1 s rewind to the freeze, and the similar rounds land:
  - ivory, never orange
  - the current round above the real pieces, pushed apart so all five show; earlier ones fade to small dots
  - defenders fade; tags and trails go
  - a large plant marker with its count
  - it ends on "7 rounds from 4 earlier matches"
- **Fixed from the trial:**
  - A held A or B no longer skips the reveal: repeats and lone modifiers are ignored, with a unit test.
  - The call box is 372×178.
  - Dimming covers only the floor, so the background has no rings.
  - Site letters keep clear of players at the start, the freeze and the verdict. The browser check caught a letter on a player at the verdict on Split round 23 and on Ascent.
- **Also caught:** the clock said 1:20 while the text said 1:21 for a stop at 19.98 s. Both now round the same way, with a test.

### Step 3: start and result screens on the table
- **Start:** the same table, with one short panel in the call box's place: who you are, and the earlier plants as one tick per plant ("34 plants in 4 earlier matches: an even split").
- **Result:** the same table at the plant, with every similar round's plant on it, and the evidence in a column:
  - the verdict, and the read judged against the footage. Round 17 called B gives "B was a fair read: 6 of the 7 similar rounds went B."; called A, "You beat the footage."
  - the strongest clue first, with one tick per round
  - whether the similar rounds lean on one match ("from their previous match, v Evil Geniuses")
  - then the A-side clue, a tell when one exists, and every earlier plant
  - one line from the backtest: 69 of 82
- The old screens are gone (`MapView`, `Evidence`, `SplitBar`, `TapeStrip`, `floor.ts`), along with their CSS.

### Checked
- 1440×900 and 390×844 on all six Split rounds and Ascent 12, with right and wrong calls, and both calls on round 17.
- An in-browser geometry check at the start, the freeze, the verdict and the result found no player off screen, under a panel or tag, under a site letter, or overlapping another.
- Unit tests and the typecheck pass.

## 2026-12-24 (evening): seven fixes, then every drill and sessions (job 2, part A)

### JetBrains tools: what was used
- **Shared run configurations:** a fifth one, `Pipeline tests` (`npm run test:pipeline`, Python `unittest`), committed beside the other four. I still have not confirmed from here that they show in WebStorm's Run menu.
- **IDE browser:** not used for this part. Every check needed timed key presses across six rounds in a row, and the IDE tab stops animating when it is hidden, so the session runs went through Playwright.
- **IDE problem check:** still not reachable from this session.

### The fixes
1. **The favourite baseline, settled.** It is the site with the most plants among the same earlier rounds; a tie of k sites scores 1/k. The build gives 115.5 of 269 (22 ties), 41 of 82 (10), 74.5 of 187 (12) and 28 of 55 (8), the expected figures exactly. It goes in the README table and the result panel's last line. No favourite is quoted for the 11 MIBR rounds.
2. Round 17's heading reads "What the footage said" when the similar rounds pointed away from the plant.
3. Name tags keep clear of plant markers and their counts (round 23 at 1920×1080, round 19 at 1024×768: none overlap).
4. On the phone's result screen the focused button no longer scrolls the page (`focus({ preventScroll: true })` in place of `autoFocus`), and name tags are hidden there.
5. Both loadouts in the desktop clock panel: "Loadout 18,500 v 2,000" on round 14.
6. One fresh key press or a click on the table moves the reveal on a step: plant, rewind, landing. A held key still never does.
7. The playing view's margin comes from the panels' measured size, not 300 px a side. The 1024×768 start map went to 881 px.

### Every drill, in sessions
- The pipeline now builds every round the drill rule picks: **55 drills from 17 matches, 49 read right by the similar rounds**, matching the brief's list match by match. Each drill is checked against the backtest's own verdict for that round as it is built.
- **Sessions, in play order:** G2 v MIBR on Split (6), G2 v Cloud9 on Ascent (4, you defend as Cloud9), G2 v MIBR on Ascent (5), then Haven (6 and 5), Ascent (7 and 6), Split (7), Lotus (5) and Pearl (4). `?session=` and `?drill=` open them.
- **Three sites:** Haven and Lotus get three keys and three letters in map order (C, B, A from the left on both, as drawn), and evidence rows for every site. The "nobody on the A side" clue is left off those two maps.
- **Between rounds:**
  - The clock panel shows "Round 2 of 6" as ticks: filled when read right, outlined when not.
  - On the result, `Space` is Next round, `R` is Again, and Play on is a quiet text button.
  - The next round is fetched during the current one. It opens on its first moment with its score and rolls by itself after 1.5 s.
  - Each call, whether it was right, and the time from the tape stopping to the key are kept in sessionStorage.
  - After the last round there is a plain list, as asked.
- **Caught while checking:** the first switch between rounds froze the page for 1.4 s. A CPU profile in the browser showed two causes:
  - the 2400 px floor texture was redrawn for every round
  - the site letter search ran millions of floor lookups on the phone, where no spot is wholly on floor

  The texture and the floor mask are now cached per map, and the letter search steps by a third of the letter's size, refining around the best spot when it must. The next round now appears in about 20 ms, with no long task.

### Checked
- **All six MIBR rounds in a row by keyboard only**, at 1440×900 (calls alternating with and against the footage), at 1366×768 (with the skip keys) and at 390×844 (both). Every round passed a geometry check at the start, freeze, verdict and result. No player was off screen, under a panel or tag, or under a letter, and no tag covered a plant marker. The stored records matched the calls.
- One Haven round, one Lotus round (a wrong call) and the first Cloud9 round, at 1440×900.
- Pipeline tests (7: the tie rule, the session order) and app tests (38, including the three-site key order and the session links and records), and the typecheck.
- **Seen in the data, not fixed:** one Lotus player appears as "Player 1" (no name in the feed).

## 2026-12-24 (night): every team's evidence, the end of a match, quiet sites (job 2, part B)

### JetBrains tools: what was used
- **Host for the session:** the work ran in the same Air agent session inside WebStorm, committing step by step (B1 to B6, plus the review fixes and the local dates).
- **Air's IDE tools:** asked by the other session what WebStorm thinks the project's content root is, I tried Air's `execute_tool` bridge (`air-ide tool call execute_tool`). Only the UI and app tools are exposed to this session; `search_file` and the project-model tools are not, so I could not answer from inside the IDE. I read `.idea/modules.xml` and `cloud9.iml` on disk and changed nothing.
- **IDE browser:** not used. The checks need timed key presses through whole sessions, and the IDE tab stops animating when hidden, so they ran in Playwright, as before.
- **Not mine:** WebStorm deletes and restores `.idea/jsLibraryMappings.xml` by itself. It is left out of every commit for now, as agreed.

### What came from the second Claude session
A second Claude session (the one writing the Devpost page) acted as designer and reviewer. From it came:
- **The brief** for this part (`internal/JOB-2B.md`), the review of part A (`internal/REVIEW-2A.md`), and the later fixes: fixed site letters, "you" in blue, one row per site on the phone start, the end screen's button wording, and dates in local time.
- **The pictures:** `end-split.png`, `end-ascent.png`, `end-1280.png`, `end-phone.png`, `quiet-ascent.png`, `quiet-1280.png`, `quiet-phone.png`, `letters-fixed.png`, and the throwaway mock-up code behind them. Their geometry and CSS values were taken; every hand-set position was replaced by a rule.
- **The reference numbers** (`internal/reference/expected.json`) and the letter-spot rule (`letter_spots.mjs`). Every number this build produces was compared with them and matched; the totals are now written into the pipeline tests. Nothing from `internal/` is in any commit.

### What was built
- **B1:** the evidence is every team's planted attack rounds from the 130 matches, each frozen at its own stop. 874 drills in 215 sessions on 11 maps; testable 2,048 of 3,059, 6–7 agree 1,029 of 1,231, drills 727 of 874, Cloud9 defended 52 of 64.
- **Review fixes:** one fixed spot per site letter, worked out in the pipeline from all 4,640 plants (within 0.004 of the reference); the old per-round letter search is gone. "You" is blue.
- **B2:** the result panel's Count them rows and the light on the quiet side.
- **B3:** chips in place of plant diamonds, stacked when close, tall stacks sliding apart.
- **B4:** the end of a match, with the headline rules in a tested module (19 tests, including two hits and no quiet side).
- **B5:** the quiet sites page, `?quiet=ascent-A`; all 144 table cells and the mid groups match the reference.
- **B6:** the start panel's sentence for a newcomer, and a quiet Presnap name on the start, end and quiet sites screens.
- **Dates:** shown in Los Angeles or Toronto time; 50 of the 130 matches had shown a day late in UTC.

### Checked
- In a browser at 1440×900, 1280×720, 1920×1080, 1024×768 and 390×844: the start, freeze and result, the end of all three opening matches, and quiet sites for Ascent, Haven and Bind (40 screens). No console errors, nothing past the window or its panel after two fixes found this way (the comparison rows at 1024, the left panel at 1440 and 1280).
- A whole Lotus session by keys only with reduced motion on: no chip animates, the end screen's main button takes the focus and Space.
- App tests (67), pipeline tests (13), the typecheck.

## 2026-12-24 (late): stay or leave, and the library (job 3)

### JetBrains tools: what was used
- **Host for the session:** the same Air agent session inside WebStorm, committing step by step (C1 to C6).
- **IDE browser:** not used, for the same reason as before: the checks play whole sessions with timed key presses. They ran in Playwright.
- **Not mine:** `.idea/jsLibraryMappings.xml` is still left out of every commit.

### What came from the second Claude session
- **The brief** (`internal/JOB-3.md`), the pictures (`stay-*.png`, `library*.png`) and the throwaway mock-up code behind them, rewritten here with every hand-set value replaced by a rule.
- **The reference numbers** (`internal/reference/expected-stay.json`). Every total, the Cloud9 totals and all seven Ascent rounds match; they are now in the pipeline tests. Nothing from `internal/` is in any commit.

### What was built
- **C1:** the stay-or-leave rounds in the pipeline: 1,687 drills in 449 sessions on eight maps, 111 as Cloud9, and the counts by mid, earlier matches only.
- **C2, C3:** the question and the answer on the table: the quiet site lit, mid half-lit and counted, "you" in blue, `S` and `L`, the verdict, the four sentences that weigh the choice.
- **C4:** the end of a stay-or-leave match: rounds by mid group, the headline rules, the two costly endings for you and the real team, the chart against the pros.
- **C5:** the library, both tabs, with the Cloud9 filter, played ticks, arrow keys, and a phone list.
- **C6:** the opening order (Split, Ascent as stay or leave, Lotus), the end buttons, an address for every screen, and the Presnap name leading to the library once a match is played.

### Checked
- In a browser at 1440×900, 1280×720, 1920×1080, 1024×768 and 390×844: the question, verdict and answer for Ascent round 8 and a Haven round where the defender was killed, the end of a session of eight (MIBR v Cloud9 on Pearl), and both library tabs (45 screens). No console errors.
- The opening chain: the Split end names "Next: Ascent, as Cloud9", Space opens it, and a reload mid-round keeps the round.
- Keys only with reduced motion: Enter in the library rehearses, three rounds by `S`/`L` and Space, nothing animates.
- App tests (94), pipeline tests (22), the typecheck.

## 2026-12-24 (late): one look for every screen (from the second session)

### What came from the second Claude session
- **A code patch, applied as given** (`one-language.patch`, commit 42fa29f). The second session wrote it on a clean copy of c5cb7a0 after reviewing part B and job 3 (`internal/REVIEW-2B-3.md`), with pictures `one-*.png`. It fixes a sentence that contradicted itself on three-site maps, quiet-page ticks that vanished (Lotus B) and overflowed a phone, chip stacks sliding off the map at the end of a match, unreadable S and L hints, captions cut off at 1024, and attackers' names covering mid on a phone. It also gives every screen one look: the typewriter face only for the running clock, sentence case, and three colours with one meaning each.
- I read the patch before applying it, then checked one round of call the site (Lotus round 20, the three-way case), one of stay or leave, and quiet sites for Lotus B at 390×844 (504 ticks, no overflow). No console errors.

### Done here after it
- The two leftover "plain for now" comments, the unused `--right` and `--wrong` colours, and the library now opens on the cell with the most rounds Cloud9 defended (NRG on Pearl; MIBR on Pearl in stay or leave). App tests 96.

## 2026-12-24 (night): Opponents, the night before, and the map as a model (job 4 and 4b)

### JetBrains tools: what was used
- **Host for the session:** the same Air agent session inside WebStorm, committing step by step (D1 to D5, 4b, and the review fixes), locally only.
- **IDE browser:** not used. The checks time whole rounds, the tilt and the chips landing, and compare many screen sizes in one run, so they ran in Playwright, as before.
- **Not mine:** `.idea/jsLibraryMappings.xml` is still left out of every commit.

### What came from the second Claude session
- **The briefs** (`internal/JOB-4.md`, and the rewritten 4b for the map), the reviews (`internal/REVIEW-4.md`), and decisions asked of it: the lift follows the tilted picture's fade, a JPEG encoder written here rather than a package, no third picture for the 40 to 44 degree pages, and 129 matches everywhere.
- **The pictures** (`night-*.png`, `repeat*.png`, `find-*.png`) and the throwaway mock-up code behind them (`internal/design/next-pick/`), rewritten here on the app's own pieces.
- **The reference numbers** (`internal/reference/expected-scout.json`, `expected-scout-pages.json`). The extraction totals, the Expect table, the page totals and every finding on all 340 pages match, and the team tempo figure was then computed rather than typed; they are in the pipeline tests. Nothing from `internal/` is in any commit.

### What was built
- **D1 to D4:** the scouting numbers and page files in the pipeline; the Opponents page (`?scout=`) with its pickers, halves, Operator, "Show what happened", phone layout and empty states; the "What repeats" chart (`?repeats`); one navigation on every page but a playing round.
- **4b:** each map as a stone model drawn once in the pipeline (`pipeline/ground.py`, `pipeline/floor.mjs`, `pipeline/jpeg.mjs`, no packages): heights from the ability files, worn trails from paths, one low lamp, a flat and a tilted picture with block masks and a margin, and a lift table so players and letters stand on the drawn ground.
- **D5:** rehearse the spots (`?find=`): tap or arrow keys, the real rounds land, metres off on the ground, the end count, guesses kept on the device.
- **D6:** the README's Opponents section and this entry.

### Checked
- In a browser at 1440×900, 1280×720, 1920×1080, 1024×768 and 390×844: Opponents for NRG, Leviatán, Sentinels and G2 on Haven, a Cloud9 page and an all-footage page; the chart; the rehearsal through to its end, by mouse, touch and keys only, with reduced motion on the phone. No console errors.
- All 11 maps at the start and the freeze on desktop and phone; with the lift, 98.7 to 99.5% of player samples land on the drawn block (95.8 to 99.5% without); the quietest floor is at least 2.19:1 against the table; first picture in 205 to 400 ms; frames during the tilt under 34 ms.
- App tests (120), pipeline tests, the typecheck.

## 2026-12-24 (night): the online demo, a static site (job 5 and its review)

### JetBrains tools: what was used
- **Host for the session:** the same Air agent session inside WebStorm, committing locally only (fb3762a, 0565955).
- **IDE browser:** not used. Each pass plays the three opening matches by keys and reloads 13 pages at several sizes, in Chromium and in WebKit, so it ran in Playwright scripts.
- **Not mine:** `.idea/jsLibraryMappings.xml` is still left out of every commit.

### What came from the second Claude session
- **The brief** (`internal/JOB-5.md`) and the review (`internal/REVIEW-5.md`, four must-fixes and eight smaller items), and its own check of the build in both browsers, which found the font blocked by the content security policy at the same time as the pass here did. It published the demo; this session did not. Nothing from `internal/` is in any commit.

### What was built
- **The demo folder** (`pipeline/demo.py`, `npm run demo:data`): the opening match, every round Cloud9 defended, the Opponents nights before Cloud9's matches, quiet sites with their dots snapped to a half-metre grid and carrying no match or date, and an end-of-match file per session so no full rows ship. `pipeline/test_demo.py` checks it against an allowlist.
- **The demo build** (`VITE_DEMO=1`, `npm run build:demo`, `build:publish`): a short page for any address the demo doesn't hold, the library's note on what is in it, a content security policy that allows only the site's own files, and the headers as `_headers` and `vercel.json`.
- **The review's fixes:** the phone map fitted to the room above the keys, the keys as a bar at the bottom, the stay end screen clear of the navigation, the Opponents address kept on reload, retries for a picture that fails, and the credit line.

### Checked
- On the built demo, Chromium at 1440×900 and 390×664 and WebKit at 1440×900 and 375×553: the three opening matches to their end screens, 13 pages each reloaded, no console errors, no 404s, no outside requests, no sideways scroll, and the question and keys inside the window at every call.
- App tests (127), pipeline tests (45), the typecheck.
- **Afterwards, the first screen on a far connection** (980de00): a small boot script starts the first round, its map and its pictures at once, and the four fonts the first screen uses are inside the CSS. The README gives both measurements and how each was taken.
- **A fault in the test browser, not in Presnap:** in the WebKit that Playwright installs (webkit-2405), mouse clicks sometimes land in the wrong place. A click on the end screen's Next button failed on both the live build and the new one at 1440×900, although the button was under the pointer; the second session measured the error (an offset and a scale of about 1.11). Keys and touch work, so the WebKit checks use those.

## 2026-12-25 (night): Round desk, an Air app (job 6)

### JetBrains tools: what was used
- **Air app:** `.air/apps/round-desk.yaml` starts `.air/apps/round-desk.mjs` (committed earlier in 743b8db), a small server that Air runs beside the session. Its view lists the 16 opening rounds or the 175 rounds Cloud9 defended. For each round it shows the facts from the built round file, a Play it button, a note field, and Fine, Problem and Ask the agent. Marks are kept outside git in `.awb/`.
- **Air's approval:** Air would not start the app until the user allowed it. The request is a banner at the top of the building session's own view, with Allow Once, Always Allow in This Project and Deny. The user's first approvals did not reach it. The second session found the right banner from the user's screenshot.
- **Air's view checks:** `air-ide ui check` passed all six states of the view it was given before approval, the no-data one among them. Once approved, `air-ide app call round-desk show` answered RENDERED, and `air-ide ui screenshot` showed the view in the IDE's dark theme.
- **IDE browser:** opened the first opening round's Play it address and read the page: Split, round 14, G2 Esports attacking MIBR, 6–7, the tape stops at 1:18, the same as the view says.
- **Not checked:** the light theme. The view uses only Air's own components, with no colours of its own, but it was not switched to light and looked at, because that would change the user's IDE theme.

### What came from the second Claude session
- **The brief and the steps**, and the rule that only the user marks rounds. No round was marked here: the marks file does not exist yet.

### Checked
- The server's tests (11, on a made-up data folder): the lists, a round's facts, a mark kept across a restart, a broken marks file, refused ids and paths, no data, the protocol and that every part of the view is reachable.

## 2026-12-25 (early morning): the plant time in the text (job 9)

### JetBrains tools: what was used
- **Host for the session:** the same Air agent session inside WebStorm, committing locally only (55ed847).
- **Round desk:** the user approved the app in the session's banner and tried its buttons; the marks were saved.

### What came from the second Claude session
- **The fault and the fix to make.** It played the 16 opening rounds to their answers and compared them with the GRID files in its own code. The answer text said "0:00 left" for a spike planted with 59.5 to 60 s left, in 16 of 2,561 rounds, three of them in the demo. The text's clock also rounded differently from the running clock, a second apart in 1,169 rounds.

### What was built
- **One clock for plant times:** the end-of-match story, the stay answer and the Table's plant label now use the running clock's rule (`formatClock`), and the old rounded clock is gone. Ascent round 8's plant, 5.17 s before the end, now reads "0:06 left", as the running clock showed it.

### Checked
- Tests first: 59.95 s and 59.5 s read "1:00", 119.6 s reads "2:00", and for both kinds of round the time in the text equals the running clock's for the same number. They failed before the fix with "0:00".
- App tests (147), pipeline tests (45), the typecheck.

## 2026-12-25 (morning): Round desk in the write-ups (job 10)
- The README's JetBrains section shows Round desk's view as Air rendered it before any marks (`docs/round-desk.png`, from the session's own screenshot), and AI_SHOWCASE.md tells its part in one short section.

## 2026-12-25 (morning): ready to be judged (job 12)

### JetBrains tools: what was used
- **Host for the session:** the same Air agent session inside WebStorm, committing locally only (6a66267, 6581b56, 083ca0d, 80fa5f7, 6b5a49f and this entry's commit). Nothing pushed.
- **IDE browser:** not used. The checks time the first screen through a slow proxy in two engines and measure layout shifts, so they ran in Playwright.

### What came from the second Claude session
- **The brief** (`internal/JOB-12.md` and `JOB-12B.md`): what an automated first reader and a first visitor meet, Riot Games' legal sentence and where it must show, the Category 1 table, and the three findings for Cloud9 with their numbers, which it had checked against its own reference. Nothing from `internal/` is in any commit.

### What was built
- **The demo's front door:** words without JavaScript, `llms.txt`, indexable, the boot script inside the page and allowed by its hash, the phone's start screen laid out from its first frame, and Riot's sentence on the start screen and the library.
- **Opponents:** a half with no habits links to the other half's.
- **The README's front door:** judges start here, three things it tells Cloud9 (`docs/cloud9-own-habit.png`), the brief line by line, check it yourself. AI_SHOWCASE gained the table of what WebStorm and Air did.
- **CI** on GitHub (`.github/workflows/ci.yml`), passing without the match data.

### Checked
- Through a proxy adding 300 ms to every request, three runs each, old against new: the start screen in 0.9 s instead of 1.1 s (Chromium) and 0.8 s instead of 1.1 s (WebKit). Layout shift on the phone's start screen 0.001, from 0.156 at 390×844 and 0.20 at 360×640; the desktop's stays 0.001.
- The start screen at 1440×900, 1280×720, 390×844 and 360×640, old against new: stage, start panel and Roll tape in the same places; only the credit is longer. The Chromium demo pass: three opening matches and 13 pages at 1440 and 390, no errors.
- App tests (149), pipeline tests (45), the typecheck, the demo build, and a fresh clone without the data.
- **Afterwards (12C), two wording faults on Opponents found by the second session:** the page said "tripwire" where the game, the README and the brief say "trapwire"; and the strip named the game's word in brackets even when it was the same word ("skuba, alarmbot (Alarmbot) from A Site"). Both fixed in `src/scout/data.ts`, with tests that failed first; `docs/cloud9-own-habit.png` taken again. App tests (151), the typecheck.

## 2026-12-25: Cloud9's Game Changers team, and the second test (job 13)

### JetBrains tools: what was used
- **Host for the session:** the same Air agent session inside WebStorm, committing locally only, one commit per step (6141cb6, e593996, 416dc18, 84908ae, 1f2d46f, b85db50, f499a1b, ed25f23, 88cf425 and this entry's commit). Nothing pushed.
- **WebStorm:** it wrote its Git mapping, `.idea/vcs.xml`, which is committed (6141cb6).
- **IDE browser:** not used. The screens were checked at two sizes in Playwright, with scripts that measure cut text, overflow and console errors on each page.
- **Not from the IDE:** 43464e4 was made by the second session's script outside the IDE, after two commit messages were reworded. It only updates commit numbers in AI_SHOWCASE.md and this log.

### What came from the second Claude session
- **The brief** (`internal/JOB-13.md`) and its reference counts for Game Changers. Before this session started, the second session ran this repo's finished pipeline on the new matches outside the repo, then counted the main numbers again in its own code: the repeats table, the forecast's score, the 15 pages with Cloud9 GC, sarie's strip match by match, and the players who changed team. They are copied into `pipeline/gc_expected.json` and held by `pipeline/test_gc.py`. Nothing from `internal/` is in any commit.

### What was built
- **A second competition** (416dc18): Game Changers NA 2025 and 2026 read from `../presnap-gc-data` (or `PRESNAP_GC_DATA_DIR`) and scouted on its own into `derived/gc/`, with its own caches. The code that names and counts habits did not change. Without the folder, the build says so in one line and goes on.
- **The strip for players who changed team** (84908ae): their earlier matches for another team showed "?" as the opponent (16 VCT habits, 244 in Game Changers, counting the "^-^" pages). They now name the opponent, with the team the player was with then. The same fix found 12 Game Changers habits that had named the player's own team as the opponent.
- **Opponents** (1f2d46f): the team picker in two groups, VCT Americas 2025 and Game Changers NA. Game Changers pages leave out quiet sites, which are VCT only.
- **Summit, and Breeze** (b85db50, f499a1b): their floors built from Game Changers rounds, keeping only the main piece. Breeze was not in the brief; no Cloud9 GC page is on it, so the demo leaves it out.
- **What repeats** (ed25f23): the second test as one table under the chart.
- **The demo** (88cf425): the 15 pages with Cloud9 GC, their index, the second test and Summit. 21.7 MB in 334 files before, 23.4 MB in 356 after.
- **The words:** the README's four things (`docs/cloud9-gc-own-habit.png`; `docs/cloud9-own-habit.png` taken again, the orange column moved), METHOD's second test, `llms.txt` and an AI_SHOWCASE story.

### Found and reported, not adjusted
- The reference said 608 Game Changers pages; the build wrote 617. The team "^-^" had no letters for an address, so its 9 pages were hidden files. It now gets `team-4557`, and the test expects 608 plus those 9.
- Shopify Rebellion Gold has two team ids (2025 and 2026). They stay two teams, as the data has them; the strip treats them as one name.
- The site row: 1,518 of 3,067 here, 1,518 of 3,066 in the reference. One planted round was played twice, and both plays are counted.

### Checked
- Every number in the reference matched. VCT's files are byte for byte the same as before, apart from the strip's opponents in 10 files, checked against a build of 416dc18.
- At 1440×900 and 390×844: the Cloud9 GC Lotus page before and after the reveal, Summit, a strip with a former team, the `:3` page, the team picker and What repeats. No cut text, no overflow, no console errors. In the built demo, the Chromium demo pass came back clean, and any other Game Changers address opens the page that says it isn't in the demo.
- A fresh clone without any match data: app tests 155, the typecheck, pipeline tests 45 run and 20 skip. With only the VCT data (Game Changers switched off): the build says it left Game Changers out, its 3,105 files equal the full build's, app tests 155, pipeline tests 53 run and 10 skip. With all the data and the demo built: 155, and 59 pipeline tests with none skipped.
- **Afterwards (13B), from the second session's review:** on phones, the strip's text was painted over the sticky "Show what happened" button. The panel is a flex column, so the strip's z-index counted even though it isn't positioned; the foot now sits above it and is solid from where its buttons start (checked by scrolling three pages at 390×844, one with one button and two with two). Also: no gendered pronouns about players in the documents, comments or test names; what the second session counted again, said exactly in METHOD, AI_SHOWCASE and this log; 244 "?" everywhere. App tests (155), pipeline tests (59), the typecheck.
- **Afterwards (13C):** LICENSE is plain MIT, so GitHub can recognise it; the paragraph saying the GRID data isn't covered was taken out, as the README's licence section already says so. AI_SHOWCASE's table no longer says the agent made every commit: 42fa29f was the checker's patch, applied and committed here, and 43464e4 was made outside the IDE.
- **Afterwards (13D):** the video's link in the README (the links line and Judges, start here) and in `llms.txt`; the README says the narrator's synthetic voice was made with ElevenLabs, as the video's title does.
