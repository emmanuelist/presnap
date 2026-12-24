# Presnap

Rehearse an opponent's real VALORANT rounds. The tape plays on a top-down map and stops before the attack commits. You call the site. The real round plays on and the table shows whether you read it. Then the tape rewinds to the freeze, and the most similar earlier rounds land one by one, each with the spot where its spike really went down. Every number comes only from matches played before the round, with the count beside it.

Built for the Cloud9 × JetBrains *Sky's The Limit* hackathon, Category 1 (VALORANT).

**Status:** 55 drills from 17 of G2 Esports' matches on five maps, played in sessions of four to seven rounds. The opening session is G2 attacking MIBR on Split (VCT Americas Stage 1 2025 Playoffs, 3 May 2025, map 3): rounds 14, 16, 17, 19, 22 and 23, in the order they were played. Then G2 v Cloud9 on Ascent (17 August 2025, with you as Cloud9), G2 v MIBR on Ascent, and every other drill by map, in date order. Open a session with `?session=g2-cloud9-ascent-2025-08-17` or one round inside its session with `?drill=split-2775993-r17`. Local only: there is no hosted demo yet.

**The match or the map is chosen by hand; the rounds never are.** Every round in the data that passes the drill rule (below) is a drill, and none was dropped for going the wrong way: Split round 17 went A after 6 of the 7 similar rounds went B, and it stays, as do the other five the similar rounds got wrong.

## What a drill is

All on one table, from the first screen to the last.

1. **Start.** The map is already on the table, with one short panel: who you are, who you face, the score, and how the opponent split between the sites in earlier matches (one tick per plant).
   Every later round in a session skips this panel: it opens on its first moment with its score, and rolls by itself after a second and a half (`Space` rolls it at once). The clock panel shows where you are, one tick per round, filled when you read it.
2. **Tape.** The round plays from 1:30 on the round clock, seen straight down. Attackers leave short trails.
3. **Presnap.** The tape stops near 1:20, on a moment the feed recorded. The camera tilts to the table in under a second, and the floor dims everywhere except the attackers and the sites.
4. **Call.** The keys follow the map, left to right: on Split the B key is on the left because B is on the left of the map. Haven and Lotus have three sites and three keys (`A` / `B` / `C`).
5. **The round plays on** at once, fast enough to reach the plant within about 8 seconds. From here to the similar rounds, one fresh key press or a click on the table moves on a step (to the plant, the rewind, the landing); a held key never does.
6. **Verdict.** At the plant, light falls on that site and its letter turns orange: "Good read. They planted B." or "They planted B." It holds for two seconds.
7. **Rewind.** The tape runs back to the freeze in a second. "Could you have read it?"
8. **Similar rounds land** on the frozen positions, one at a time, in ivory (orange is always the real five): their five positions, then a marker where that round's spike really went down, one tick per round. Under 5 seconds; any fresh key press skips it (a held key does not), `G` replays it.
9. **Result.** The same table, with the evidence in a panel. The read is judged against the footage as well as the result: on round 17, calling B gets "They planted A. B was a fair read: 6 of the 7 similar rounds went B." The strongest clue comes first (the similar rounds, and whether they lean on one match), then whether anyone was on the A side, a player tell if one exists, and every earlier plant on the map. One line says how often the footage was right when it was this sure, and how often always guessing their more-planted site would have been. `Space` goes to the next round, `R` plays this one again.
10. **Session over.** For now, a plain list: each round's score, your call, what they planted, and how long you took from the tape stopping to your key. Your calls are kept for the browser tab (sessionStorage), so a reload does not lose the session.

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
npm test && npm run test:pipeline && npm run typecheck
```

The dev server serves `/derived/*` from `../presnap-derived/derived`. Nothing derived from GRID data is ever written inside the repo.

## How the numbers are made

**Evidence comes only from matches played before the round**: what a coach would really have had. "Before" is by full scheduled start time, because G2 played two matches on 3 May 2025.

- **Pool:** G2 attack rounds on the drill's map with a G2 plant, from valid games (`meta/games.csv`, `session_valid`).
- **The stop:** the moment the feed recorded nearest 20 s after barrier drop (between 16 and 28 s) at which every living attacker has a real position sample within 0.75 s. No interpolated moment is ever the question.
- **Earlier rounds:** pool rounds from earlier matches whose plant came at least 8 s after the stop, so the round was still open at that moment.
- **Site:** the site callout nearest the plant position. **Region:** each player is placed at the nearest named callout.
- **Similar rounds:** the 7 earlier rounds whose attacker positions at the stop are closest to this one (symmetric mean nearest-player distance). Each carries its real plant position from the feed. No path is ever drawn between a similar round's positions and its plant.
- **The drill rule**, which never looks at the result: at least 6 of the 7 similar rounds agree, at least 15 earlier rounds from 3 matches, a buy phase of 25–35 s, at least four attackers alive at the stop, and the plant at least 8 s after it.

### Does the method work, or did we pick rounds that make it look good?

The pipeline scores the method on every testable G2 attack round in the data, not only the drills. A round is testable when it has at least 15 earlier rounds from 3 matches and its plant came at least 8 s after its stop.

| Rounds | The 7 most similar earlier rounds named the right site | Always guessing the site they had planted most |
|---|---|---|
| All testable G2 attack rounds (20 matches) | 160 of 269 (59%) | 115.5 (43%; 22 ties) |
| When 6 or 7 of the 7 agree | 69 of 82 (84%) | 41 (50%; 10 ties) |
| When 5 or fewer agree | 91 of 187 (49%): these are never drills | 74.5 (40%; 12 ties) |
| Rounds the drill rule picks (17 matches) | 49 of 55 (89%) | 28 (51%; 8 ties) |
| G2 v MIBR on Split, all 11 attack rounds | 8 of 11 | not quoted: 3 or 7, depending on which earlier plants count |

The favourite is the site with the most plants among the same earlier rounds the similar rounds are drawn from. When k sites tie for most and the real site is one of them, the round scores 1/k, which is where the halves come from.

Limits: one team, one season of matches, and rounds from the same match are not independent of each other. The drill shows all ten players, as coaches' film does; in a match a defender sees or hears only some of them.

### The opening session's numbers

| Round | Score | Stop | Earlier rounds | A side at the stop | 7 most similar | Planted |
|---|---|---|---|---|---|---|
| 14 | 6–7 | 21.96 s | A 14, B 14 | nobody: B 7 of 7 | B 7 | B, 54.6 s |
| 16 | 8–7 | 19.95 s | A 14, B 15 | someone: A 14, B 8 | A 7 | A, 37.5 s |
| 17 | 8–8 | 19.85 s | A 14, B 16 | someone: A 14, B 8 | B 6, A 1 | A, 82.6 s |
| 19 | 9–9 | 19.98 s | A 14, B 15 | nobody: B 7 of 7 | B 7 | B, 49.1 s |
| 22 | 11–10 | 19.83 s | A 14, B 16 | someone: A 14, B 8 | A 6, B 1 | A, 50.7 s |
| 23 | 12–10 | 19.80 s | A 14, B 16 | nobody: B 8 of 8 | B 7 | B, 90.3 s |

All from 4 earlier matches. On paper G2 split evenly on Split. For round 19, 4 of the 7 similar rounds come from G2's previous match, against Evil Geniuses. Round 23 was map point (12–10), not match point; G2 won the series on the fourth map.

### Data caveats found while building

- GRID records a position when an event touches a player: about once a second, sometimes several seconds apart. Dots move in straight lines between samples.
- **The first seconds after barrier drop are unreliable.** The snapshot sent at barrier drop, and the event positions in the first ~5 s, put attackers past the lobbies sooner than anyone can run there. By ~10 s, depth matches running speed from spawn. So the tape starts at 1:30, and the snapshot is ignored.
- About a quarter of rounds have a buy phase far longer than 29 s (timeouts, pauses). In at least one, players moved before the logged barrier drop, so drill rounds must have a normal-length buy phase.
- In rounds with no plant, the round-won event comes exactly 100 s after barrier drop, which confirms the round clock. The round-end event comes about 7 s later.
- **Plants cluster to the exact unit.** Of the 119 plants on Split in G2's matches (both teams), 24 sit within one unit of a single spot, a corner plant wedged against the same geometry. 12 of G2's own 65 Split plants are there, which is 12 of their 28 on B. So the reveal stacks markers and shows a count instead of scattering them.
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
