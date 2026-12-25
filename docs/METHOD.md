# How Presnap works, and how far to trust it

The method behind [Presnap](../README.md) (try it at [presnap-valorant.vercel.app](https://presnap-valorant.vercel.app)): what each screen does, how every number is made, how it was checked, and what it cannot tell you.

## Summary

**What it is.** A VALORANT round-rehearsal tool built from the GRID data of VCT Americas 2025 and Masters Toronto (130 matches provided, 129 with usable rounds). Two drills share one table: **Call the site** (the tape stops before the attack commits, you call the site, then the real round plays on) and **Stay or leave** (you are the defender nearest a site nobody is attacking). There are 874 call-the-site drills and 1,687 stay-or-leave drills. **Opponents** shows, for the night before a match, what that team's players kept doing in their earlier matches.

**Only the past counts.** Every habit, forecast and set of similar rounds comes from matches played before that round or that night, by full scheduled start time, with its count beside it. The season-wide pages (Quiet sites, What repeats) count the whole season. The drill rule picks rounds without looking at their result: no round was dropped for going the wrong way, and 147 drills went against the similar rounds.

**What repeats.** Named from earlier matches and counted in the next one, a player's habits come back well above what everyone else does in the same place (same agent on the map: 1,963 of 2,291); a team's plan does not (the site they plant: 1,171 of 2,448, against 1,154 of 2,437 for everyone else's favourite). So the scouting page names players' habits, and the drills read the round itself. A second test, on 183 Game Changers matches the method had never read, held too, less strongly ([below](#second-test-game-changers)).

**Does it hold up.** The 7 similar rounds named the site in 2,048 of 3,059 testable rounds, and in 1,029 of 1,231 when 6 or 7 of them agreed. Simply counting earlier rounds with the same number of attackers on each site does as well (2,093 and 1,026), which is why the result panel teaches counting. Expect, the scouting forecast, said 3,771 rounds across 340 nights and the habits came back in 3,769; for one habit on one night it is still off by 18 points on average. Every number was built twice in separate code and they match, but the two are not fully independent: the tie rules came from the first version.

**What it does not show.** That players improve, that knowing a habit wins rounds, or where an ability landed (the feed has where the player stood). Rounds from one match are not independent, only planted rounds are in the pool, and the drill shows all ten players, as coaches' film does.

## The data and the opening

**Status:** from the VALORANT matches of VCT Americas 2025 and Masters Toronto in the hackathon data (130 provided; 129 have usable rounds, because Paper Rex v Gen.G has no valid game, so every count below says 129): 874 call-the-site drills in 215 sessions on all 11 maps, and 1,687 stay-or-leave drills in 449 sessions on the eight maps with a mid. The opening is three matches: G2 attacking MIBR on Split (3 May 2025, call the site: rounds 14, 16, 19, 22 and 23), G2 v Cloud9 on Ascent (17 August, stay or leave as Cloud9: rounds 2, 3, 4, 5, 8, 11 and 12) and NRG v Cloud9 on Lotus (29 August, call the site as Cloud9: rounds 15, 19, 20 and 23). After that, the **library** (`?library`) holds every drill.

Every screen has an address, so a link opens one session (`?session=g2-esports-v-cloud9-ascent-2025-08-17`), one round (`?drill=split-2775993-r23`), a library cell (`?library=stay&cell=g2-esports.ascent`), a quiet sites cell (`?quiet=ascent-A`), a night before (`?scout=nrg.haven.2843069`), the chart (`?repeats`) or a rehearsal (`?find=nrg.haven.2843069`), and a reload keeps you there.

**The match or the map is chosen by hand; the rounds never are.** Every round in the data that passes the drill rule (below) is a drill, and none was dropped for going the wrong way: Lotus round 19 went C after 7 of the 7 similar rounds went A, and it stays, as do the other 146 rounds the similar rounds got wrong.

Dates are shown where the match was played (Los Angeles, or Toronto for Masters); the UTC start orders matches and decides what counts as earlier.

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
8. **Similar rounds land** on the frozen positions, one at a time, in ivory (orange is always the real five): their five positions, then an ivory chip where that round's spike really went down. The real plant is an orange chip on top. Chips that land close together stack, so the height of a stack is the count. Under 5 seconds; any fresh key press skips it (a held key does not), `G` replays it.
9. **Result.** The same table, with the quiet side lit and the evidence in a panel. The read is judged against the footage as well as the result: "They planted C. A was a fair read: 7 of the 7 similar rounds went A." First the similar rounds (which teams, and whether they lean on one match), then **Count them**: for each site, the earlier rounds with the same number of attackers there at the stop, and how many were planted there ("A, nobody there: planted A 2 of 46"; "B, 2 there: planted B 19 of 35"). One line says how often the footage was right when it was this sure. `Space` goes to the next round, `R` plays this one again.
10. **The end of a match.** Every round of the session as a small table, and the one that teaches the most as a large one: the last round where the spike went to a quiet site, else the last round with a quiet side. Its table carries a chip for every earlier round, by any team, with the same site quiet ("44 of 46 went B before this match", "+3 in it"), the words for what happened, and how often that site was planted anyway compared with another. Your calls are kept for the browser tab (sessionStorage), so a reload does not lose the session.
11. **Quiet sites, every map** (`?quiet=ascent-A`): when nobody attacks a site at the stop, how often they planted it anyway, for every map and site at six clock times, with the chosen map lit: every attacker in every such round, orange where they planted it anyway, and who held mid.
12. **The library** (`?library`): "874 rounds. Pick an opponent." Every tick is one real round: rows are the attacking teams, most rounds first, columns are maps, and ticks run in date order. Blue ticks are rounds Cloud9 defended, and "Show only those 64" keeps just those. Played rounds are at full strength, and a wrong call is an outline. Pick a cell ("G2 on Ascent, 24 rounds, 8 matches") and Rehearse opens the session of its first round you haven't played. Arrow keys move between cells, `Enter` rehearses. On a phone it is a list of opponents. The Presnap name leads here once you have played a match.

## Stay or leave

The same table, a different question, asked of the defender.

1. **Start.** "Nobody is near your site. Stay and guard it, or leave and help the others?" You are the defender nearest a site no attacker is near, in blue.
2. **Ask.** The tape stops near 1:20. The quiet site is lit, mid is half-lit with how many attackers are in it. "Nobody's here. Stay or leave?" `S` stays, `L` leaves; `R` rewatches.
3. **Verdict.** The round plays on to the plant: "They came." in orange, or "Nobody came."
4. **The answer.** What the real defender did in the next 15 s ("OXY stayed. G2 planted B with 0:06 left, and Cloud9 defused it and won the round."), and how often that site was planted when it was this quiet, split by how many attackers held mid: "Quiet B on Ascent: one or two in mid, 4 of 38." Below it, how often the nearest defender stayed, in the same groups. Earlier matches only.
5. **The end of a match.** Every round as a small table under its mid group, a headline from your choices ("They had mid. You left."), a count of the two costly endings (you left and they came; you stayed and nobody came) for you and for the real team, and a chart of how often you stayed by mid against the pros. The main button opens Quiet sites at the last round where they came.

**How the rounds are picked:** every planted attack round on a map with a mid that has a stop (see [How the numbers are made](#how-the-numbers-are-made)), at least four attackers alive, no plant in the first 8 s after it, and a quiet site with a defender on it. The defender asked is the one nearest that site's callout; when two sites are quiet, the one with fewer defenders, then the letter. **Stayed** means that defender's nearest callout is still on that site 15 s after the stop (or at the plant, if sooner); a defender killed before then counts as neither.

| Attackers in mid at the stop | They planted the quiet site (1,687 drill rounds) | The nearest defender stayed (pros) | Cloud9 stayed |
|---|---|---|---|
| Nobody | 46 of 624 | 461 of 948 (49%) | 38 of 73 |
| One or two | 115 of 591 | 619 of 880 (70%) | 44 of 63 |
| Three or more | 177 of 472 | 735 of 882 (83%) | 53 of 59 |

The more attackers hold mid, the more often the quiet site is hit, and the more often the pros stay. 222 drill rounds have two quiet sides; in 59 the defender was killed before the 15 s were up. "Stayed" is positional, from event-timed samples, and nothing here says staying won or lost a round.

## Opponents: the night before

A coach's question for this category: what does this team do, and how sure can I be? The page opens on NRG on Haven, the night before Cloud9 v NRG (29 August 2025), and any team, map and night can be picked. Everything on it comes from that team's matches before the night.

- **The likely five** and their agents, then the habits, one half at a time: "s0m puts the smoke wall up from A Sewer: 23 of 30 rounds before; Expect 7 in 10." A habit is one player using one ability from one spot (within 3 m) in at least 8 earlier rounds over 2 matches, in 40% of their rounds or more. A spot most players use too is left out and counted ("Left out: 1 habit that most teams share"). At most five per half, strongest first.
- **Pick a habit** and its chips stand on the table: one chip per earlier round, at the spot where the player stood (the data has where the player stood, not where the ability landed), with a pale wedge for the direction they faced. **Show what happened** adds the night itself in orange.
- **Who has the Operator**, and where they stood with it.
- **Two competitions.** The team picker has VCT Americas 2025 and Game Changers NA, read apart (see [Second test](#second-test-game-changers)). Quiet sites, the library and the drills are VCT only, so Game Changers pages leave them out.
- **Rehearse the spots** (`?find=`): each habit becomes a question whose answer is a place. "Where does s0m put the smoke wall up from?" Tap the table (or move the ring with the arrow keys) and call it; the real rounds land, then how far off you were in metres on the ground, or "Spot on" within 5 m. The end says how many you knew. Guesses stay on the device.

### What repeats

Before trusting a habit, we checked which kinds come back. For every team and night, each habit was named from earlier matches only, then counted in the next match. "Everyone else" is what other teams' players do most in the same place: the guess you can make without scouting. 129 matches (`?repeats` draws this as a chart).

| | Before the match | In the next match | Everyone else's favourite |
|---|---|---|---|
| **What a player does** | | | |
| Same agent on this map | – | 86% (1,963 of 2,291) | 13% (295 of 2,291) |
| Who has the Operator | 85% | 78% (910 of 1,174) | – |
| **The same ability from the same spot, by how often before** | | | |
| 8 or more in 10 | 92% | 82% (1,543 of 1,880) | 52% (893 of 1,733) |
| 7 to 8 in 10 | 75% | 67% (549 of 819) | 45% (357 of 797) |
| 6 to 7 in 10 | 64% | 53% (524 of 980) | 29% (276 of 939) |
| 5 to 6 in 10 | 54% | 41% (741 of 1,828) | 24% (398 of 1,639) |
| 4 to 5 in 10 | 44% | 30% (720 of 2,396) | 15% (324 of 2,170) |
| Under 4 in 10 | 29% | 16% (730 of 4,471) | 9% (238 of 2,682) |
| **4 or more in 10, all together** | – | 52% (4,077 of 7,903) | 31% (2,248 of 7,278) |
| **What a team plans** | | | |
| The site they plant | 55% | 48% (1,171 of 2,448) | 47% (1,154 of 2,437) |
| Where the spike goes down | 50% | 39% (712 of 1,817) | 40% (723 of 1,799) |
| Defenders per side, at 1:20 | 26% | 18% (450 of 2,530) | 19% (485 of 2,525) |
| Attackers per side, at 1:20 | 24% | 17% (408 of 2,415) | 18% (428 of 2,408) |
| Where the Operator stands | 35% | 18% (66 of 366) | 21% (76 of 356) |

Players repeat; plans don't. A player's spot comes back well above what everyone else does there, and the stronger the habit before, the more often it came back. A team's site, spike spot and setup at 1:20 come back no more often than the guess you can make without scouting, so the page names players' habits and leaves team plans to the drills, which read the round itself. Teams do keep a tempo: a team slower to the plant than others in its earlier matches stays slower, by about 4 seconds (216 team-and-match pairs), which is too little to call a round by.

### How Expect works

A habit's share before ("23 of 30") overstates the next match: habits fade, and the strongest-looking ones are partly luck. So **Expect** does not repeat the share. It looks up the habit's band (8 or more in 10, 7 to 8, and so on) and says how often habits in that band came back in the next match, counting only matches before the night: "Expect 7 in 10". With fewer than 50 earlier rounds in that band it says "too early" rather than a number. It is a rate from earlier matches, not a promise.

### Can you trust Expect?

The forecast was made for every night from the matches before it and then scored against the night itself: across 340 nights, 759 habits scored in 7,243 rounds, Expect said **3,771** rounds and the habits came back in **3,769**. Using each habit's plain share before instead would have said 4,612. As a total it is close; for one habit on one night it is still off by 18 points on average. We tried richer forecasts on the same nights (706 habits): a model with six inputs (the share, the last match, other players at the spot, the sample size, the buy phase and the half) was only slightly better, 17.4 points off against the table's 18.2, so we kept the table anyone can check by hand. Whether knowing these habits wins rounds has not been tested.

### How it was checked

Every number on these pages was built twice, in separate code: the pipeline here, and the first version the designs were drawn from. They match: the extraction totals, the Expect table, the page totals, and every finding on all 340 pages, now held in the pipeline tests. The rules for breaking ties (which spot is the favourite, the shared rule at exactly 25 points) came from that first version, so the two are not fully independent.

### Second test: Game Changers

Then we ran the same method, unchanged, on matches it had never read: Game Changers North America, 2025 and 2026 (189 matches provided, 183 with usable rounds, 9,155 rounds). The code that names and counts habits was fixed before these matches were downloaded; only the list of events it reads changed. Game Changers is read on its own: its Expect learns only from earlier Game Changers matches, and its pages take their season totals from it.

| Came back in the next match | First test: 129 matches, VCT Americas and Masters Toronto 2025 | Second test: 183 matches, Game Changers NA 2025 and 2026 |
|---|---|---|
| Same agent on this map | 1,963 of 2,291, 86% (guess 13%) | 2,284 of 3,136, 73% (guess 418 of 3,136, 13%) |
| Same ability, same spot, 4 or more in 10 before | 4,077 of 7,903, 52% (guess 31%) | 4,632 of 9,205, 50% (guess 2,517 of 8,645, 29%) |
| Of those, 8 or more in 10 | 1,543 of 1,880, 82% (guess 52%) | 1,125 of 1,515, 74% (guess 764 of 1,460, 52%) |
| Who has the Operator | 910 of 1,174, 78% | 1,023 of 1,655, 62% |
| The site they plant | 1,171 of 2,448, 48% (guess 47%) | 1,518 of 3,067, 49% (guess 1,455 of 3,055, 48%) |
| Expect: said, then came back | 3,771, then 3,769 of 7,243, over 340 nights | 3,787, then 3,925 of 7,723, over 429 nights |

All six habit bands, Game Changers beside VCT:

| The same ability from the same spot | VCT, next match | Game Changers, before | Game Changers, next match | Game Changers, everyone else's favourite |
|---|---|---|---|---|
| 8 or more in 10 | 82% (1,543 of 1,880) | 88% | 74% (1,125 of 1,515) | 52% (764 of 1,460) |
| 7 to 8 in 10 | 67% (549 of 819) | 75% | 62% (870 of 1,413) | 38% (513 of 1,347) |
| 6 to 7 in 10 | 53% (524 of 980) | 65% | 53% (835 of 1,572) | 28% (429 of 1,519) |
| 5 to 6 in 10 | 41% (741 of 1,828) | 54% | 42% (982 of 2,351) | 23% (496 of 2,198) |
| 4 to 5 in 10 | 30% (720 of 2,396) | 44% | 35% (820 of 2,354) | 15% (315 of 2,121) |
| Under 4 in 10 | 16% (730 of 4,471) | 30% | 16% (667 of 4,186) | 10% (290 of 2,907) |

The claim held: a player's spot comes back well above the guess in every band, and the stronger the habit before, the more often it came back; the team's plans come back no more often than the guess (the spike's spot 1,000 of 2,306 against 1,018 of 2,279, defenders per side at 1:20 384 of 2,527 against 431 of 2,512, where the Operator stands 106 of 573 against 114 of 571). The weaker parts: habits come back less often in Game Changers (the agent 73%, the Operator 62%); one habit on one night is off by 21.8 points on average (18.2 in VCT); and the total ran 138 rounds too low (it said 3,787 and 3,925 came back).

The second session counted these again in its own code, on the same matches: the same agent, who has the Operator, all six bands with everyone else's favourite, the site with its guess, and the forecast's 429 nights, rounds, said and came back. The rest (the bands' "before" column, the 21.8-point average miss, the spike's spot, defenders per side, and where the Operator stands) comes from the pipeline alone. The two counts agree on everything but one planted round in 3,067: its site row is 1,518 of 3,066, because it keeps one play of a round that was played twice. Four rounds appear twice because the match went back to the start of the round, one in VCT and three in Game Changers. Both plays are counted, because both were played. (VCT: series 2748744, Lotus, round 11. Game Changers: 2833684 Haven round 2, 2934525 Pearl round 14, 2934571 Split round 14.)

## How the numbers are made

**Evidence comes only from matches played before the round**: what a coach would really have had. "Before" is by full scheduled start time, because some teams played two matches in a day.

- **Pool:** every team's attack rounds on the drill's map that ended in a plant, from the 129 matches (valid games only, `meta/games.csv`, `session_valid`). Each earlier round is frozen at its own stop.
- **The stop:** the moment the feed recorded nearest 20 s after barrier drop (between 16 and 28 s) at which every living attacker has a real position sample within 0.75 s. No interpolated moment is ever the question.
- **A round counts** when the attackers planted, it has a stop, at least four attackers are alive there, and the plant came at least 8 s after it.
- **Site:** the site callout nearest the plant position. **Region:** each player is placed at the nearest named callout. A site is **quiet** when no living attacker's nearest callout belongs to it.
- **Similar rounds:** the 7 earlier rounds whose attacker positions at the stop are closest to this one (symmetric mean nearest-player distance), by any team.
- **The drill rule**, which never looks at the result: at least 6 of the 7 similar rounds agree, at least 40 earlier rounds from 5 matches, a buy phase of 25–35 s, at least four attackers alive at the stop, and the plant at least 8 s after it.

### Does the method work, or did we pick rounds that make it look good?

The pipeline scores the method on every testable attack round in the 129 matches, not only the drills. A round is testable when it passes the counting rules above and has at least 40 earlier rounds from 5 matches.

| Rounds | The 7 similar rounds named the site | Count them | Always guessing the usual site |
|---|---|---|---|
| Every testable round (117 matches) | 2,048 of 3,059 (67%) | 2,093 | 1,460.5 (48%; 45 ties) |
| When 6 or 7 of the 7 agree | 1,029 of 1,231 (84%) | 1,026 | 671.5 (55%; 15 ties) |
| When 5 or fewer agree: never drills | 1,019 of 1,828 (56%) | 1,067 | 789 (43%; 30 ties) |
| Rounds the drill rule picks (116 matches) | 727 of 874 (83%) | 724 | 486.5 (56%; 11 ties) |

**Count them does just as well.** Counting earlier rounds with the same number of attackers on each site, and picking the site that was planted most often given that count, names the site about as often as the 7 similar rounds: 1,026 against 1,029 when they agree, 2,093 against 2,048 over every testable round. It needs no footage matching at all, which is why the result panel teaches it. The usual site is the one planted most among the same earlier rounds; when k sites tie and the real site is one of them, the round scores 1/k, which is where the halves come from.

Before this, the method was tested on G2 alone: 49 of 55 drills (89%) from 17 matches.

### Quiet sites

When a site was quiet at 1:20, the attackers still planted it in 648 of 3,589 rounds (18%), from 5 of 74 on Split A to 69 of 163 on Sunset B. Who holds mid matters on maps that have one: with nobody in mid the quiet site was planted 67 times in 882, with three or more there 248 in 692. Only rounds that ended in a plant count, and quiet means nobody was there, not that nobody was heard.

### Limits

- One season of one region plus one international event; 21 teams, and some have few rounds on some maps.
- Rounds from the same match are not independent of each other, and the strongest teams supply the most rounds.
- Only planted rounds: rounds the attackers lost or gave up before a plant are not in the pool, so these are shares of plants, not of rounds.
- The drill shows all ten players, as coaches' film does; in a match a defender sees or hears only some of them. Quiet is positional, from event-timed samples.
- Nothing says leaving a quiet site cost or saved a round: that was tested, and it doesn't hold.

### The opening sessions' numbers

Call the site. The Ascent rounds below are now a library session; the opening plays Ascent as stay or leave.


| Match | Round | Stop | 7 similar | Planted | Count them at the stop |
|---|---|---|---|---|---|
| G2 v MIBR, Split | 14 | 21.96 s | B 6 of 7 | B | A nobody: 2 of 46 · B 3 there: 28 of 33 |
| | 16 | 19.95 s | A 6 of 7 | A | A 4 or 5: 68 of 79 · B nobody: 15 of 82 |
| | 19 | 19.98 s | B 7 of 7 | B | A nobody: 2 of 46 · B 2 there: 19 of 35 |
| | 22 | 19.83 s | A 6 of 7 | A | A 2 there: 14 of 22 · B nobody: 15 of 82 |
| | 23 | 19.80 s | B 6 of 7 | B | A nobody: 2 of 46 · B 2 there: 19 of 35 |
| G2 v Cloud9, Ascent | 2 | 19.83 s | B 7 of 7 | B | A nobody: 35 of 122 · B 3 there: 19 of 25 |
| | 3 | 22.63 s | A 6 of 7 | A | A 2 there: 29 of 36 · B nobody: 28 of 126 |
| | 5 | 19.71 s | A 7 of 7 | A | A 3 there: 25 of 29 · B nobody: 28 of 126 |
| | 8 | 18.72 s | A 7 of 7 | **B** | A 3 there: 25 of 29 · B nobody: 28 of 126 |
| NRG v Cloud9, Lotus | 15 | 17.22 s | A 6 of 7 | A | A 4 or 5: 141 of 207 · B, C nobody: 79 of 473, 33 of 258 |
| | 19 | 20.15 s | A 7 of 7 | **C** | as round 15 |
| | 20 | 19.95 s | C 6 of 7 | **B** | C 3 there: 49 of 114 · A, B nobody: 36 of 233, 79 of 473 |
| | 23 | 22.55 s | C 6 of 7 | C | C 4 or 5: 130 of 172 · A, B nobody: 36 of 233, 79 of 473 |

Split's rounds draw on 265 earlier rounds from 24 matches, Ascent's on 289 from 29, Lotus's on 693 from 56. Round 23 on Split was map point (12–10).

### Data caveats found while building

- GRID records a position when an event touches a player: about once a second, sometimes several seconds apart. Dots move in straight lines between samples.
- **The first seconds after barrier drop are unreliable.** The snapshot sent at barrier drop, and the event positions in the first ~5 s, put attackers past the lobbies sooner than anyone can run there. By ~10 s, depth matches running speed from spawn. So the tape starts at 1:30, and the snapshot is ignored.
- About a quarter of rounds have a buy phase far longer than 29 s (timeouts, pauses). In at least one, players moved before the logged barrier drop, so drill rounds must have a normal-length buy phase.
- In rounds with no plant, the round-won event comes exactly 100 s after barrier drop, which confirms the round clock. The round-end event comes about 7 s later.
- **Plants cluster to the exact unit.** Many plants sit within one unit of a single spot, a default plant wedged against the same geometry. So chips stack instead of scattering, and each site letter has one fixed spot worked out from all 4,640 plants, clear of where the stacks rise.
- **Players who changed team.** A player's earlier matches for another team count toward their habits (habits are the player's). The strip names who each of those matches was against and, under it, the team they were with then ("Shopify Rebellion Gold", "with Ghost Gaming"). Before this, those matches read "?" (16 VCT findings, 244 in Game Changers), and 12 Game Changers findings named the player's own team as the opponent, when they had played against the page's team.
- **Two ids, one name.** Shopify Rebellion Gold has one team id for 2025 and another for 2026. They are counted as two teams, as the data has them; the strip treats them as one name.
- **A name with no letters.** The Game Changers team "^-^" has no letters for an address, so its id stands in (`team-4557`).
- **Maps only Game Changers plays.** Summit (new in 2026) and Breeze have their floor built the same way, from Game Changers rounds and ability supplements. On these two, a piece that doesn't touch the main floor is dropped (Summit had one). The other maps keep their pictures.
- **Players standing together.** When pieces would overlap on screen, they are pushed apart by a few pixels, or fanned onto the smallest ring that fits them. That is far less than the error of event-timed position samples, and a lone piece never moves.

## The online demo (a static site)

```bash
npm run demo:data     # a small part of ../presnap-derived/derived -> ../presnap-derived/demo
npm run build:demo    # the app plus that folder at /derived -> dist-demo/ (VITE_DEMO=1)
npm run preview:demo  # http://localhost:5198
VITE_SITE_URL=https://… npm run build:publish   # the same, with the share picture's full address (refuses without it)
```

The demo holds the opening match (G2 v MIBR on Split), every round Cloud9 defended (64 call the site, 111 stay or leave), the 54 Opponents nights before Cloud9's matches and of Cloud9's own, the 15 Game Changers nights that involve Cloud9 GC (8 of its own, 7 before facing it) with Summit's map, quiet sites for all 11 VCT maps, and the "Players repeat" chart with the second test. Season totals stay the full ones (874 and 1,687 drills, 340 nights; 429 in Game Changers), because they describe the method. The quiet-sites dots carry no match or date and sit on a half-metre grid, so no match can be rebuilt from them; their counts were made from the full rows first. An address the demo doesn't hold opens a short page that says so. It makes no outside requests: no analytics, no cookies, fonts served with the site, and a content security policy that allows only its own files and the one script inside the page, by its hash. The build writes its headers (long cache for hashed files, short for the data) both as `_headers` and as `vercel.json`. `pipeline/test_demo.py` checks the folder. `dist-demo/` is never committed.

On a far connection the first screen would wait for a chain of files, one round trip each. In the demo, a tiny script of its own (`src/boot.ts`, filled in from the demo index at build time) starts the first round, its map and its pictures as soon as the page arrives, and only for the plain start address. The first screen's four font files are inside the CSS. Measured from opening the page, three runs each, old against new: with 300 ms added to every request and 10 Mb/s (Chrome at 1440×900, until Roll tape shows), the start screen in 1.9 s instead of 2.4 s and the map in 2.1 s instead of 3.2 s; with the same delay and no bandwidth limit (Chromium and WebKit, until the fonts are in), the start screen in 1.1 s instead of 2.1 s. Later the script moved inside the page, ahead of the stylesheet, so it starts those files as the page arrives rather than one round trip later. Measured the second way, three runs each, at 1440×900 and 390×844: the start screen in 0.9 s instead of 1.1 s in Chromium and 0.8 s instead of 1.1 s in WebKit; the map in 0.9 s instead of 1.1 s in Chromium and 1.0 s instead of 1.1 s in WebKit. On a phone the start screen is laid out for the phone from its first frame, so nothing moves while it loads (layout shift 0.001, from 0.16 at 390×844 and 0.20 at 360×640).

## Sources

- **GRID match data:** the official hackathon dataset (`cloud9esports/stl-hackathon-2026-grid-starter`), used under its licence and never redistributed.
- **Map callouts and the minimap transform:** [valorant-api.com](https://valorant-api.com) (a community API built from game files). Only callout names and coordinates are used; no Riot artwork.
- **The map is not artwork.** The ground is a model built from the parsed matches: its outline is every place a player stood (about 89,000 samples on Ascent), its height is the median height players stood at in each cell (from the ability files' z, without falling or underground samples), and the pale trails are where they walked. Heights are drawn 1.45 times taller than life, so steps read from above; there are no walls.
- It is drawn once in the pipeline (`pipeline/floor.mjs`, no packages) under one low lamp from the top left: a flat picture for while the tape plays, and one for the tilted table, with a lift table so each player stands on the drawn ground.
- Every picture keeps a clear margin around the block. Icebox's right side ends in a straight line because the position data does: the floor stops at one column, 131 cells tall, with nothing past it.

## Method evidence and limits

Freezing play before the outcome and asking for a prediction is *temporal occlusion* training. A 2024 meta-analysis in *Sports Medicine* (Müller et al., 12 intervention studies) found large gains in visual anticipation that transferred to field tests. That research covers physical sport, not esports, and nothing here shows that players learn from Presnap yet.
