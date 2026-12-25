# Presnap

**Players repeat. Plans don't.** Scout the player, then rehearse the read on the opponent's real rounds.

![The freeze on Split, round 14: G2's five attackers on the stone map, the tape stopped before they commit](docs/freeze.png)

**Try it:** [presnap-valorant.vercel.app](https://presnap-valorant.vercel.app), the opening match, every round Cloud9 defended and the nights before Cloud9's matches, in the browser with nothing to install.
**Video:** <!-- VIDEO: the link goes here once the user approves publishing it --> to come.

- **The night before.** **Opponents** shows what a team's players kept doing in their earlier matches: the spot each one uses an ability from, who has the Operator, who plays which agent, and how often to expect it.
- **The round itself.** **Call the site**: the tape stops before the attack commits, you call the site, then the real round plays on and the earlier rounds like it land on the map. **Stay or leave**: you are the defender at the site nobody is attacking; stay, or go and help?
- **Why trust it.** The forecast was scored on every night it could have been used: across 340 nights it said 3,771 of 7,243 rounds, and the habits came back in 3,769. For one habit on one night it is still off by 18 points on average.

## Who it is for

A coach has one evening before a match: the opponent's earlier matches, and a question about the five players they will face. Then five players have to carry what the coach found into the server.

Presnap gives the coach the players' habits with the count behind each one, taken only from matches before the night. It gives the players reps on that opponent's real rounds, frozen before the commit, with what happened and the evidence afterwards. All of it comes from the VALORANT matches of VCT Americas 2025 and Masters Toronto in the hackathon data: 874 call-the-site drills and 1,687 stay-or-leave drills from 129 matches.

## What repeats, and what doesn't

Each habit was named from earlier matches only, then counted in the next match. "Everyone else" is what other teams' players do most in the same place: the guess you can make without scouting.

| Named before the match | Came back in the next | Everyone else's favourite |
|---|---|---|
| Same agent on this map | 86% (1,963 of 2,291) | 13% (295 of 2,291) |
| Same ability from the same spot, 4 or more in 10 before | 52% (4,077 of 7,903) | 31% (2,248 of 7,278) |
| of those, 8 or more in 10 before | 82% (1,543 of 1,880) | 52% (893 of 1,733) |
| Who has the Operator | 78% (910 of 1,174) | – |
| The site the team plants | 48% (1,171 of 2,448) | 47% (1,154 of 2,437) |
| Where the spike goes down | 39% (712 of 1,817) | 40% (723 of 1,799) |

A player's habit comes back well above the guess; a team's plan doesn't. So Opponents names players' habits, and the drills read the round itself. The full table, the forecast, and how every number was made and checked are in **[docs/METHOD.md](docs/METHOD.md)**.

## Built with JetBrains

- **WebStorm** holds the whole project, the TypeScript app and the Python pipeline. `.idea/` is committed with five shared run configurations: Data — build drills, Dev server, Tests, Pipeline tests and Typecheck.
- **JetBrains Air** ran the coding agent as a session inside WebStorm. It wrote the code, ran the tests and committed step by step. Air's IDE browser checked the still screens and caught a real bug: a dimming mask that was in the page but never drawn.
- **A second agent session**, outside the IDE, wrote the briefs and reviewed each step on a clean copy. The log says what came from it.
- **One person directs it:** chose the project's name and the look, and decides what gets published.
- **Round desk**, an Air app in this repo (`.air/apps/round-desk.yaml`): a panel in the WebStorm session that lists the 16 opening rounds and the 175 rounds Cloud9 defended. Each round opens in Presnap with one click and can be marked Fine or Problem, and a Problem can be handed to the agent, which checks the built round against the GRID match it came from. A mark never changes which rounds are drills. It needs the full data and `npm run dev`.

<img src="docs/round-desk.png" width="640" alt="Round desk in WebStorm's Air session: a table of the 16 opening rounds, each marked Not looked at with an Open link, and below it the card for Split round 14 with its score, players, Play it button, note field and Fine and Problem buttons">

*Round desk in WebStorm: the 16 opening rounds, and the card for one of them.*

What was used, job by job: [docs/JETBRAINS_LOG.md](docs/JETBRAINS_LOG.md). How it went: [AI_SHOWCASE.md](AI_SHOWCASE.md).

## Run it

Needs Node 20+ and Python 3.14+ (for the standard library's `compression.zstd`).

**Without the match data**, everything but the drills themselves works:

```bash
npm ci
npm test                 # the app's tests
npm run test:pipeline    # tests that need the match data skip and say so
npm run typecheck
npm run dev              # http://127.0.0.1:5199 opens and says which command to run
```

**With the match data.** The GRID data is licensed for the hackathon only and is **never** in this repo. Put it next to the project:

```
hackathons/
├── stl-hackathon-2026-grid-starter/   GRID data (read only): val/, meta/
├── presnap-derived/                   created by the pipeline: drills, map grid, caches
└── presnap/                           this repo
```

```bash
npm run data   # parse feeds -> ../presnap-derived (override with STL_DATA_DIR, PRESNAP_OUT_DIR)
npm run dev    # http://127.0.0.1:5199
```

The dev server serves `/derived/*` from `../presnap-derived/derived`. Nothing derived from GRID data is ever written inside the repo. The online demo is built the same way from a small part of it: see [docs/METHOD.md](docs/METHOD.md#the-online-demo-a-static-site).

## What we don't claim

- That players improve from it, or that Cloud9 would have won. Neither has been tested.
- That coaches told us anything. We have not spoken to one.
- That a habit will happen, or that knowing it wins rounds.
- Where an ability landed. The feed has where the player stood.
- That movement between recorded positions is exact. They come about once a second.

## Sources and licence

Built for the Cloud9 × JetBrains *Sky's The Limit* hackathon, Category 1 (VALORANT). Match data: the official hackathon dataset from GRID, used under its licence and never redistributed. Map callouts: [valorant-api.com](https://valorant-api.com), names and coordinates only; the map is a model built from where players stood, not artwork. More in [docs/METHOD.md](docs/METHOD.md#sources).

MIT for the code (see [LICENSE](LICENSE)). The GRID data is not covered and is not included.

Match data: GRID. Not endorsed by Riot Games, Cloud9 or JetBrains.
