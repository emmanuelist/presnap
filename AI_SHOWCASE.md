# The agent that wasn't allowed to believe itself

Presnap was built by one person and two AI agent sessions. One agent built: it ran as a JetBrains Air session inside WebStorm, wrote the code, ran the tests and committed step by step. The other checked: it worked outside the IDE, wrote the briefs, computed the numbers again on its own, and reviewed each step on a clean copy. The person chose what to make and decided anything that mattered. This is how that went, in four moments, each with the commit or file that shows it.

## 1. The idea died on the data

We expected teams to repeat their plans: same site, same setup, night after night. The plan was a scouting page built on that. Before building it, the pipeline named each habit from a team's earlier matches only, then counted it in the next match, against the guess anyone can make without scouting: what everyone else does most in the same place.

Plans didn't repeat. The site a team usually planted came back in 1,171 of 2,448 rounds (48%); guessing everyone's favourite site got 1,154 of 2,437 (47%). Players did: the same agent on the same map came back in 1,963 of 2,291 (86%), and an ability used from the same spot in 8 or more of 10 earlier rounds came back in 1,543 of 1,880 (82%).

So the page changed. Opponents names players' habits, with the count behind each one, and leaves team plans to the drills, which read the round itself. The numbers are in `pipeline/scout.py` and its tests, and the page that draws them is commit `64d6b34` (`?repeats` in the app). "Players repeat. Plans don't." became the first line of the README because the data said it first.

<!-- PICTURE: the "Players repeat. Plans don't." chart -->

## 2. Two sessions, one builder and one checker

The builder never marked its own work as right. For every page, the checker produced reference numbers in separate code, from its own reading of the data: extraction totals, the forecast table, every finding on all 340 scouting nights. The builder's pipeline had to match them, and the matches now live in the pipeline tests, so they are checked on every run.

The checker was not fully independent, and we say so wherever it matters. The rules for breaking ties (which spot is the favourite, a shared spot at exactly 25 points) came from the checker's first version, so both sides share them. Both sessions were also the same kind of model. A matching number shows the code does what was meant; it does not show the meaning was right.

## 3. What the checker caught

- **A page that passed its tests and showed nothing.** Opened directly or reloaded, the Opponents page drew an empty table. Adding the navigation had made React replace the map's element while the size hook kept measuring the old one at zero. The tests passed throughout; the checker found it by loading the page. Fixed in `a4defc4`.
- **A typed-in number.** The page said a slow team stays slow "by about 4 seconds". Nothing computed it. It is now worked out in the pipeline (3.6 s, from 216 team-and-match pairs) and tested against the checker's figure: `378bdda`.
- **Its own mistake.** The checker's briefs said 130 matches. 130 were provided, but one (Paper Rex v Gen.G) has no valid game, so 129 have rounds, and every count now says 129: `d5257ea`.
- **And the other way round.** Late on, a WebKit test of the end screen failed after a speed change, and the builder suspected its own work. The checker found the fault in the test browser itself: its mouse clicks landed in the wrong place on a blank page too. The builder confirmed it on the build from before the change, and the log says so: `84327b2`.

## 4. The person decided

<!-- MOMENT 4, held: write only what happened. The name (the user picked Presnap in Air's question prompt: docs/JETBRAINS_LOG.md) and the Table layout are recorded. The stone map choice needs its record checked. The opening rounds played and marked in Round desk go here only after the user has really marked them, with the real count. -->

## What we would do again, and what we wouldn't

Again: a checker that computes the same numbers in its own code, and tests that hold the two to each other. Every number on screen computed, with its count beside it. Each commit saying what it fixed and how it was checked. Nothing published until the person said yes.

Not again: letting the checker take its tie rules from the builder's first version, which cost us the claim of a fully independent check. And trusting a green test run to mean a page draws: the empty Opponents page passed every test. Now each screen is rendered and looked at before it counts as done.

The log of what was used, job by job, is [docs/JETBRAINS_LOG.md](docs/JETBRAINS_LOG.md). The method and every number are in [docs/METHOD.md](docs/METHOD.md).
