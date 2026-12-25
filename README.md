# Presnap

[![CI](https://github.com/emmanuelist/presnap/actions/workflows/ci.yml/badge.svg)](https://github.com/emmanuelist/presnap/actions/workflows/ci.yml) [![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

**Players repeat. Plans don't.** Scout the player, then rehearse the read on the opponent's real rounds.

![The freeze on Split, round 14: G2's five attackers on the stone map, the tape stopped before they commit](docs/freeze.png)

[Live demo](https://presnap-valorant.vercel.app) · [Video](https://youtu.be/p1cqd4A0yhU) · [Method and every number](docs/METHOD.md) · [How it was built](AI_SHOWCASE.md) · [JetBrains log](docs/JETBRAINS_LOG.md)

Before every match, coaches and players spend hours on footage to learn what an opponent keeps doing. Presnap reads the match data instead. It names each player's habits with the count behind them, says how much to expect each one next time, and lets players rehearse the opponent's real rounds, stopped just before the attack commits.

- **The night before.** **Opponents** shows what a team's players kept doing in their earlier matches: the spot each one uses an ability from, who has the Operator, who plays which agent, and how often to expect it.
- **The round itself.** **Call the site**: the tape stops before the attack commits, you call the site, then the real round plays on and the earlier rounds like it land on the map. **Stay or leave**: you are the defender at the site nobody is attacking; stay, or go and help?
- **Why trust it.** The forecast was scored on every night it could have been used: across 340 nights it said 3,771 of 7,243 rounds, and the habits came back in 3,769. For one habit on one night it is still off by 18 points on average.

## Judges, start here

1. [**The video**](https://youtu.be/p1cqd4A0yhU), under three minutes.
2. **One round, one minute.** Open the [demo](https://presnap-valorant.vercel.app), press **Roll tape** and call the site. No sign-in, and it works on a phone.
3. **The night before Cloud9 played NRG.** Read [the page](https://presnap-valorant.vercel.app/?scout=nrg.haven.2843069), then press **Show what happened**.
4. **Cloud9's own tells.** [neT's trapwire on Pearl](https://presnap-valorant.vercel.app/?scout=cloud9.pearl.2775984&half=attacker&pick=0&shown=1), as Sentinels could have seen it the night before, and [sarie's smoke wall on Lotus](https://presnap-valorant.vercel.app/?scout=cloud9-gc.lotus.2972936&half=attacker&pick=0&shown=1), as HIMMERS could have seen Cloud9's Game Changers team.
5. **What repeats, and what doesn't.** [The chart](https://presnap-valorant.vercel.app/?repeats) every claim here rests on.
6. **How WebStorm and JetBrains Air were used.** [AI_SHOWCASE.md](AI_SHOWCASE.md), with the commit behind each story.

## Four things it tells Cloud9

**1. Before NRG, on Haven: plan for mada and s0m.** Named from NRG's matches before 29 August 2025, then counted in the match against Cloud9. [Open the page](https://presnap-valorant.vercel.app/?scout=nrg.haven.2843069&shown=1)

| NRG, defending Haven | Before | Presnap said | In the match |
|---|---|---|---|
| mada (Neon) has the Operator | 35 of 37 | 8 in 10 | 4 of 4 |
| s0m (Viper) throws the smoke orb from B Site | 24 of 30 | 8 in 10 | 8 of 10 |
| s0m puts the smoke wall up from A Sewer | 23 of 30 | 7 in 10 | 10 of 11 |
| skuba (Killjoy) sets the alarmbot from A Site | 13 of 27 | 3 in 10 | 1 of 9 |

**2. What Sentinels could know about Cloud9, on Pearl.** When Cloud9 attack, neT sets the trapwire from the same spot in Mid Shops: 37 of 39 rounds over five matches, where other players did it in 6 of 23. Presnap said 8 in 10. Against Sentinels on 24 April 2025 it was 8 of 9. [Open the page](https://presnap-valorant.vercel.app/?scout=cloud9.pearl.2775984&half=attacker&pick=0&shown=1)

![Cloud9 on Pearl, the night before Sentinels: a tall stack of chips at Mid Shops, one for each round neT set the trapwire from there, with the 8 of 9 from the match in orange on top](docs/cloud9-own-habit.png)

**3. What HIMMERS could know about Cloud9's Game Changers team, on Lotus.** When they attack, sarie (Viper) puts the smoke wall up from A Lobby: 71 of 86 rounds over eight matches, where other players did it in 0 of 482. Presnap said 7 in 10. Against HIMMERS on 2 September 2026 it was 8 of 8. (The 86 include 18 rounds sarie played for Ghost Gaming; for Cloud9 it was 66 of 68.) [Open the page](https://presnap-valorant.vercel.app/?scout=cloud9-gc.lotus.2972936&half=attacker&pick=0&shown=1)

![Cloud9 GC on Lotus, the night before HIMMERS: a tall stack of chips at A Lobby, one for each round sarie put the smoke wall up from there, with the 8 of 8 from the match in orange on top; the strip below shows sarie's earlier matches, the first two with Ghost Gaming](docs/cloud9-gc-own-habit.png)

**4. What not to spend the evening on.** Who has the Operator comes back: 910 of 1,174 rounds. Where they stand with it doesn't: a player's usual spot in the first 20 seconds came back in 66 of 366, and everyone else's favourite spot in 76 of 356. So the page shows where they stood and says "Plan for mada, not for the angle."

## Who it is for

A coach has one evening before a match: the opponent's earlier matches, and a question about the five players they will face. Then five players have to carry what the coach found into the server. The organisers describe the same problem in [the Category 1 brief](https://cloud9.devpost.com/details/submission-specifics): coaches and players "spend countless hours manually scrubbing through footage".

All of it comes from the VALORANT matches in the hackathon data. The drills come from VCT Americas 2025 and Masters Toronto: 874 call-the-site drills and 1,687 stay-or-leave drills from 129 matches. Opponents reads those and, on their own, 183 Game Changers North America matches from 2025 and 2026, so Cloud9's Game Changers team has the same pages, for itself and for its opponents.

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

A player's habit comes back well above the guess; a team's plan doesn't. So Opponents names players' habits, and the drills read the round itself.

**The second test.** We ran the same method, unchanged, on 183 Game Changers matches it had never read. The same ability from the same spot came back in 4,632 of 9,205 (50%, guess 29%), the same agent in 2,284 of 3,136 (73%, guess 13%), and the site in 1,518 of 3,067 (49%, guess 48%). Players repeat there too, though less often. Plans still don't. The full table, the forecast, and how every number was made and checked are in **[docs/METHOD.md](docs/METHOD.md)**.

## How it answers the Category 1 brief

| The brief asks for | In Presnap |
|---|---|
| Where abilities are used, placed ones first | **Opponents**, for VCT Americas 2025 and Game Changers NA: trapwires, cameras, turrets, alarmbots, walls and smokes, each one a stack of chips where the player stood |
| Who has the Operator, how often, and where they set up | **Opponents**, first row: the player, how many rounds the team had one, and where they stood from 0 to 20 and from 20 to 40 seconds |
| Filters | Competition (VCT Americas 2025 or Game Changers NA), team, map and night by name; defending or attacking; one habit at a time. The library adds "only rounds Cloud9 defended" |
| Numbers a coach can read | "24 of 30", "Expect 8 in 10", one chip per real round |
| The evidence behind a tendency | Every round, match by match, and how often other players do the same there. Only matches before the night |
| Self-scouting | The same pages for Cloud9 and for Cloud9 GC: "What Sentinels could know the night before", "What HIMMERS could know the night before" |
| Ways to respond | It doesn't suggest a counter. The players rehearse the read: Call the site, Stay or leave, Rehearse the spots |

## Check it yourself

The forecast's own score, as the live page reads it (7,243 rounds, 3,771 said, 3,769 came back):

```bash
curl -s https://presnap-valorant.vercel.app/derived/scout.json | python3 -c "import json,sys; print(json.load(sys.stdin)['honesty'])"
# {'findings': 923, 'notUsed': 125, 'scored': 759, 'rounds': 7243, 'said': 3771, 'cameBack': 3769, 'plain': 4612, 'miss': 18.2}
```

A fresh clone, without the match data:

```bash
git clone https://github.com/emmanuelist/presnap && cd presnap
npm ci
npm test                 # 155 tests pass
npm run typecheck        # exits cleanly, no errors
npm run test:pipeline    # 45 run, 20 skip: the ones that need the GRID data, the built drills or the demo folder say so
```

## Built with JetBrains

- **WebStorm** holds the whole project, the TypeScript app and the Python pipeline. `.idea/` is committed with five shared run configurations: Data — build drills, Dev server, Tests, Pipeline tests and Typecheck.
- **JetBrains Air** ran the coding agent as a session inside WebStorm. It wrote the code, ran the tests and committed step by step. Air's IDE browser checked the still screens and caught a real bug: a dimming mask that was in the page but never drawn.
- **A second agent session**, outside the IDE, wrote the briefs and one styling patch, and reviewed each step on a clean copy. The log says what came from it.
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
├── presnap-gc-data/                   optional: the Game Changers NA matches, same layout (val/, val-ability-supplements/)
├── presnap-derived/                   created by the pipeline: drills, map grid, caches
└── presnap/                           this repo
```

```bash
npm run data   # parse feeds -> ../presnap-derived (override with STL_DATA_DIR, PRESNAP_GC_DATA_DIR, PRESNAP_OUT_DIR)
npm run dev    # http://127.0.0.1:5199
```

Without `../presnap-gc-data` the build says so in one line and leaves Game Changers out. The dev server serves `/derived/*` from `../presnap-derived/derived`. Nothing derived from GRID data is ever written inside the repo. The online demo is built the same way from a small part of it: see [docs/METHOD.md](docs/METHOD.md#the-online-demo-a-static-site).

## What we don't claim

- That players improve from it, or that Cloud9 would have won. Neither has been tested.
- That coaches told us anything. We have not spoken to one.
- That a habit will happen, or that knowing it wins rounds.
- Where an ability landed. The feed has where the player stood.
- That movement between recorded positions is exact. They come about once a second.

## Sources and licence

Built for the Cloud9 × JetBrains *Sky's The Limit* hackathon, Category 1 (VALORANT). Match data: the official hackathon dataset from GRID, used under its licence and never redistributed. Map callouts: [valorant-api.com](https://valorant-api.com), names and coordinates only; the map is a model built from where players stood, not artwork. More in [docs/METHOD.md](docs/METHOD.md#sources).

MIT for the code (see [LICENSE](LICENSE)). The GRID data is not covered and is not included.

The video was filmed from the running app. Its narrator is a synthetic voice, made with ElevenLabs.

Match data: GRID. Presnap isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc. Not endorsed by Cloud9 or JetBrains.
