# Presnap

Rehearse an opponent's real VALORANT rounds. The tape plays on a top-down map and stops before the attack commits. You call the site. Then the round plays out, and the evidence behind the read appears: counted on the opponent's other matches, with the sample size on every number.

Built for the Cloud9 × JetBrains *Sky's The Limit* hackathon, Category 1 (VALORANT).

**Status:** one complete drill (G2 Esports attacking Ascent v Sentinels, VCT Americas Stage 1 2025 Playoffs, round 12). Local only: there is no hosted demo yet.

## What a drill is

1. **Brief.** The real round (event, date, map, score, loadouts) and the opponent's base rate on this map ("they plant A 53 of 96, so always guessing A is right 55% of the time").
2. **Tape.** The round plays from 1:30 on the round clock. Attackers leave trails, utility casts pulse and deaths are marked.
3. **Presnap.** The tape stops at 1:15. Nothing after the stop line is shown, not even kill ticks on the timeline.
4. **Call.** A or B (keys `A` / `B`).
5. **Reveal.** The round plays on to the plant and the result. The panel then shows what gave it away at the freeze:
   - **a habit:** "with anyone A-side at 1:15, G2 planted A in 34 of 40"
   - **a player tell:** "valyn in A Main at 1:15: A in 10 of 11"
   - **look-alike rounds:** the 7 closest G2 setups at 1:15 from other matches, listed and overlaid on the map (`G`)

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

- **Pool:** G2 attack rounds on Ascent with a plant, from valid games (`meta/games.csv`, `session_valid`). Rounds with no plant are excluded.
- **Site:** the site callout nearest the plant position. **Region:** each player is placed at the nearest named callout.
- **Habit and tell:** counts over rounds from other matches, at the same freeze time.
- **Look-alikes:** the rounds whose attacker positions at the freeze are closest to this one (symmetric mean nearest-player distance), from other matches.
- **Choosing the round:** a drill round must be a normal-length buy phase (25–35 s, see below), and the habit, the tell and most look-alikes must all agree with what happened. That makes it a fair test of a real read, not a gotcha. It also means drill rounds are chosen, not random.

### Data caveats found while building

- GRID records a position when an event touches a player: about once a second, sometimes several seconds apart. Dots move in straight lines between samples.
- **The first seconds after barrier drop are unreliable.** The snapshot sent at barrier drop, and the event positions in the first ~5 s, put attackers past the lobbies sooner than anyone can run there. By ~10 s, depth matches running speed from spawn. So the tape starts at 1:30, and the snapshot is ignored.
- About a quarter of rounds have a buy phase far longer than 29 s (timeouts, pauses). In at least one, players moved before the logged barrier drop, so drill rounds must have a normal-length buy phase.
- In rounds with no plant, the round-won event comes exactly 100 s after barrier drop, which confirms the round clock. The round-end event comes about 7 s later.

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
