# The agent that wasn't allowed to believe itself

Presnap was built by one person and two AI agent sessions. One agent built: it ran as a JetBrains Air session inside WebStorm, wrote the code, ran the tests and committed step by step. The other checked: it worked outside the IDE, wrote the briefs, computed the numbers again on its own, and reviewed each step on a clean copy. The person set the goal, chose the name and the look, and decided what went public. Six moments, each with the commit or file that shows it.

## What WebStorm and JetBrains Air did

| Tool | What it did here | Where to see it |
|---|---|---|
| WebStorm | The project's IDE: it made the project model when the folder was opened, and hosted the agent session from the first commit to the last | `.idea/`, the log's first entry |
| WebStorm run configurations | Five shared ones, written as files by the agent: Data — build drills, Dev server, Tests, Pipeline tests, Typecheck | `.idea/runConfigurations/` |
| JetBrains Air, the agent session | Wrote the app and the pipeline, ran the tests, and made the commits. Two came from the checker: a styling patch it wrote, which the agent applied as given and committed, 42fa29f; and 43464e4, which only updates commit numbers, made by the checker's script outside the IDE | the git history |
| Air's question prompt | Where the person picked the name Presnap, from five options the agent had checked against GitHub | the log's first entry |
| Air's IDE browser | Checked the screens that hold still, and caught a dimming mask that was in the page but never drawn; the dimming became a canvas | `890947d` |
| Air apps | Round desk: lists the opening rounds and the 175 Cloud9 defended, opens each in Presnap, keeps a Fine or Problem mark, and hands a problem to the agent. Air kept it off until the person allowed it in a banner | `.air/apps/round-desk.yaml`, `257834e` |
| What they couldn't do for us | The IDE browser stops animating when its tab is hidden, so the timed checks ran in Playwright. WebStorm's inspections weren't reachable from the session, so no inspection results are claimed. Junie was not used | [docs/JETBRAINS_LOG.md](docs/JETBRAINS_LOG.md) |

## 1. The idea died on the data

The first idea was that a team's habits could be found in the data and drilled before match day. Before the scouting page was briefed, the checker tested that on every match. It named each habit from a team's earlier matches only, then counted it in the next match, against what everyone else does most in the same place. The builder then rebuilt those numbers in the pipeline.

Plans didn't repeat. The site a team usually planted came back in 1,171 of 2,448 rounds (48%); guessing everyone's favourite site got 1,154 of 2,437 (47%). Players did. An ability used from the same spot in 4 or more of 10 earlier rounds came back in 4,077 of 7,903 (52%), against 2,248 of 7,278 (31%) for everyone else's favourite; the strongest part of that, 8 or more in 10 before, came back in 1,543 of 1,880 (82%). The same agent on the same map came back in 1,963 of 2,291 (86%).

So the page changed. Opponents names players' habits, with the count behind each one, and leaves team plans to the drills, which read the round itself. The numbers live in `pipeline/scout.py` and its tests; the chart is `449b065`. "Players repeat. Plans don't." became the first line of the README because the data said it first.

![The app's chart: what came back in the next match, for what a player does, the same ability from the same spot, and what a team plans, each with its count](docs/repeats.png)

## 2. Two sessions, one builder and one checker

The builder's numbers had to match the checker's. For the scouting pages the checker produced reference numbers in separate code, from its own reading of the data: extraction totals, the forecast table, every finding on all 340 scouting nights. Those matches now live in the pipeline tests and run every time.

The checker was not fully independent. The rules for breaking ties (which spot is the favourite, a shared spot at exactly 25 points) came from the checker's first version, so both sides share them. Both sessions were also the same kind of model. A matching number shows the code does what was meant; it does not show the meaning was right.

## 3. What the checker caught

- **A page that passed its tests and showed nothing.** Opened directly or reloaded, the Opponents page drew an empty table. Adding the navigation had made React replace the map's element while the size hook kept measuring the old one at zero. The tests passed throughout; the checker found it by loading the page. Fixed in `8e54bb9`.
- **A wrong time that passed 144 tests.** The checker played the opening rounds and compared them with the GRID source files in its own code. The answer said "0:00 left" for a spike planted with a full minute left, because its clock rounded the seconds but not the minutes, in 16 of 2,561 rounds. Every plant time now uses the running clock's rule: `55ed847`.
- **A typed-in number.** The page said a slow team stays slow "by about 4 seconds". Nothing computed it. It is now worked out in the pipeline (3.6 s, from 216 team-and-match pairs) and tested against the checker's figure: `a05b829`.
- **Its own mistake.** The checker's briefs said 130 matches. 130 were provided, but one (Paper Rex v Gen.G) has no valid game, so 129 have rounds, and every count now says 129: `9079648`.
- **And the other way round.** Late on, a WebKit test of the end screen failed after a speed change, and the builder suspected its own work. The checker found the fault in the test browser itself: its mouse clicks landed in the wrong place on a blank page too. The builder confirmed it on the build from before the change: `2cd4cee`.

## 4. The claim was tested again

"Players repeat. Plans don't" came from one competition. So the checker found matches the method had never read, 189 from Game Changers North America in 2025 and 2026. Before the builder started, it ran this repo's finished pipeline on them, outside the repo, then counted the main numbers again in its own code. The code that names and counts habits was already fixed; the builder only gave it the new list of events (`416dc18`). Players repeated there too, less often: the same ability from the same spot came back in 4,632 of 9,205 rounds (50%), against 2,517 of 8,645 (29%) for everyone else's favourite. Plans still didn't: the site came back in 1,518 of 3,067 (49%), against 1,455 of 3,055 (48%).

The two counts agreed on every number the checker counted again, but for one planted round in 3,067. That round had been played twice: the match went back to the start of the round, and the checker had kept one play where the builder kept both. Both are counted now, because both were played. Running the new matches also turned up three faults neither count was looking for: a team called "^-^" whose nine pages were saved as hidden files, 244 habits whose match-by-match strip showed an opponent as "?" because the player was on another team then, and 12 that named the player's own team as the opponent (`84908ae`).

## 5. The check became a tool

The builder turned the checking into a tool in the repo: Round desk, an Air app (`.air/apps/round-desk.yaml`) that anyone who opens the project in WebStorm with Air can run. It lists the 16 opening rounds and the 175 Cloud9 defended, opens each in Presnap and keeps a Fine or Problem mark. Only on a click does it hand a problem to the agent, with the round's facts. A mark never changes which rounds are drills. It could not run until the person approved it in WebStorm. It came last, and no fault has come through it yet: the "0:00 left" came from the checker's own script.

## 6. The person decided

The agents proposed; the person chose. They picked the name Presnap from options the builder had checked against GitHub, in Air's own question prompt (`docs/JETBRAINS_LOG.md`), and the Table layout from three designs. They looked at the first map and asked for something more dramatic and more real. They saw the stone model that came next, asked whether going hyperrealistic would help, heard the trade-off, and chose to keep the stone map (`87f60b8`). And nothing went public without them: the demo went online only after they said yes, and only on the condition that the review's fixes passed first.

## What we would do again, and what we wouldn't

Again: a checker that computes the same numbers in its own code, and tests that hold the two to each other. Every number on screen computed, with its count beside it. Each commit saying what it fixed and how it was checked. Nothing published until the person said yes.

Not again: letting the builder take its tie rules from the checker's first version, which cost us the claim of a fully independent check. And trusting a green test run to mean a page draws: the empty Opponents page passed every test. Now each screen is rendered and looked at before it counts as done.

The log of what was used, job by job, is [docs/JETBRAINS_LOG.md](docs/JETBRAINS_LOG.md). The method and every number are in [docs/METHOD.md](docs/METHOD.md).

The checker also filmed the video from the running app, with a synthetic narrator.
