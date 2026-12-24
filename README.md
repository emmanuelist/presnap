# Presnap

Rehearse an opponent's real VALORANT rounds. The tape plays on a top-down map and stops before the attack commits. You call the site. Then the rounds that looked like this one land on the table, each with the spot where its spike really went down, and the real round plays out. Every number is counted on the opponent's other matches, with the sample size beside it.

Built for the Cloud9 × JetBrains *Sky's The Limit* hackathon, Category 1 (VALORANT).

**Status:** two drills, both G2 Esports attacking. The opener is Split v MIBR (VCT Americas Stage 1 2025 Playoffs, map 3, round 19, 9–9). The second is Ascent v Sentinels (round 12). Open a drill directly with `?drill=g2-ascent-r12`. Local only: there is no hosted demo yet.

**Drills are hand-picked.** Each round is chosen by hand for a normal buy phase and a fair read (see "Choosing the round"), not drawn at random.

## What a drill is

1. **Brief.** The real round (event, date, map, score, loadouts) and the opponent's base rate on this map ("they plant A 53 of 96, so always guessing A is right 55% of the time").
2. **Tape.** The round plays from 1:30 on the round clock, seen straight down. Attackers leave short trails.
3. **Presnap.** The tape stops (1:20 on Split). The camera tilts to the table in under a second, and everything except the attackers and the two sites dims. Both sites stay in view throughout.
4. **Call.** B or A, in map order: the B key is on the left because B is on the left of the map (keys `A` / `B`).
5. **Similar rounds land.** The 7 closest G2 setups from other matches land one at a time: their five positions, then a marker where that round's spike was really planted. One tick per round, counted as they land. Under 5 seconds; any key skips it, `G` replays it.
6. **The real round** plays on to the plant. Then the result shows what gave it away at the freeze:
   - **a habit:** "nobody on the A side at 1:20: G2 planted B in 9 of 9", with a note when the sample is small or leans on one match
   - **a player tell**, when one exists: "valyn in A Main at 1:15: A in 10 of 11" (Ascent)
   - **the look-alike rounds**, listed

   Every count leaves out the drill's own match.

## Run it

Needs Node 20+ and Python 3.14+ (for the standard library's `compression.zstd`).

The GRID data is licensed for the hackathon only and is **never** in this repo. Put it next to the project:

```
hackathons/
├── stl-hackathon-2026-grid-starter/   GRID data (read only): val/, meta/
├── presnap-derived/                   created by the pipeline: drills, map grid, caches
└── cloud9/                            this repo
```

```bash
npm install
npm run data   # parse feeds -> ../presnap-derived (override with STL_DATA_DIR, PRESNAP_OUT_DIR)
npm run dev    # http://127.0.0.1:5199
```

The dev server serves `/derived/*` from `../presnap-derived/derived`. Nothing derived from GRID data is ever written inside the repo.

## How the numbers are made

- **Pool:** G2 attack rounds on the drill's map with a plant, from valid games (`meta/games.csv`, `session_valid`). Rounds with no plant are excluded.
- **Site:** the site callout nearest the plant position. **Region:** each player is placed at the nearest named callout.
- **Habit and tell:** counts over rounds from other matches, at the same freeze time.
- **Look-alikes:** the rounds whose attacker positions at the freeze are closest to this one (symmetric mean nearest-player distance), from other matches. Each carries its real plant position from the feed. No path is ever drawn between a look-alike's positions and its plant.
- **Choosing the round:** a drill round must be a normal-length buy phase (25–35 s, see below), and the habit, the tell and most look-alikes must all agree with what happened. That makes it a fair test of a real read, not a gotcha. It also means drill rounds are chosen, not random.

### Data caveats found while building

- GRID records a position when an event touches a player: about once a second, sometimes several seconds apart. Dots move in straight lines between samples.
- **The first seconds after barrier drop are unreliable.** The snapshot sent at barrier drop, and the event positions in the first ~5 s, put attackers past the lobbies sooner than anyone can run there. By ~10 s, depth matches running speed from spawn. So the tape starts at 1:30, and the snapshot is ignored.
- About a quarter of rounds have a buy phase far longer than 29 s (timeouts, pauses). In at least one, players moved before the logged barrier drop, so drill rounds must have a normal-length buy phase.
- In rounds with no plant, the round-won event comes exactly 100 s after barrier drop, which confirms the round clock. The round-end event comes about 7 s later.
- **Plants cluster to the exact unit.** 24 of G2's 119 Split plants share one spot (a corner plant, wedged against the same geometry). So the reveal stacks markers and shows a count (×7) instead of scattering them.
- **Players standing together.** When pieces would overlap on screen, they are pushed apart by a few pixels, or fanned onto the smallest ring that fits them. That is far less than the error of event-timed position samples, and a lone piece never moves.

## Sources

- **GRID match data:** the official hackathon dataset (`cloud9esports/stl-hackathon-2026-grid-starter`), used under its licence and never redistributed.
- **Map callouts and the minimap transform:** [valorant-api.com](https://valorant-api.com) (a community API built from game files). Only callout names and coordinates are used; no Riot artwork.
- **The map is not artwork.** The floor is every place a player stood in the parsed matches (about 89,000 samples on Ascent). Cells anyone visited become floor, and heavy traffic shows as lighter lanes.

## Method evidence and limits

Freezing play before the outcome and asking for a prediction is *temporal occlusion* training. A 2024 meta-analysis in *Sports Medicine* (Müller et al., 12 intervention studies) found large gains in visual anticipation that transferred to field tests. That research covers physical sport, not esports, and nothing here shows that players learn from Presnap yet.

## JetBrains

Built in WebStorm, with the coding agent running as a JetBrains Air session. See [docs/JETBRAINS_LOG.md](docs/JETBRAINS_LOG.md).

## Licence

MIT for the code (see [LICENSE](LICENSE)). The GRID data is not covered and is not included.
