"""The second drill, "Stay or leave": nobody attacks your side. Do you stay, or go and help?

For every round with a recorded stop near 1:20, at least ALIVE attackers alive there, and no plant
in the next PLANT_AFTER s, each quiet site that still has a living defender on its side gives one
row: the defender nearest the site, and whether that defender was still on the side STAY_AFTER s
later (or at the plant, if that came first). Rounds without a plant count here too, so these rows
are what "the pros" did.

A drill round is one of those rounds on a map with a mid that ended in a plant. If two sides are
quiet, the side with fewer defenders on it is the question, then the side whose letter is further
left. Nothing looks at who won the round.
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict

from build import (ALIVE, PLANT_AFTER, ROUND_CLOCK, STOP_TARGET, Regions, attackers_at, choose_stop, dead_by,
                   display_team, local_day, map_meta, mid_group, position_at, slug)

STAY_AFTER = 15.0
STAY_SESSION_MAX = 8
GROUPS = ("none", "one or two", "three or more")


def guard_rows(rounds, series_index: dict, target: float = STOP_TARGET) -> list[dict]:
    """One row per quiet site with a living defender on its side, planted or not."""
    rows: list[dict] = []
    regs: dict[str, Regions | None] = {}
    for r in rounds:
        if not r.map:
            continue
        if r.map not in regs:
            try:
                regs[r.map] = Regions(map_meta(r.map))
            except StopIteration:
                regs[r.map] = None
        reg = regs[r.map]
        att = [t for t, s in r.sides.items() if s == "attacker"]
        dfn = [t for t, s in r.sides.items() if s == "defender"]
        if not reg or len(att) != 1 or len(dfn) != 1:
            continue
        a, d = att[0], dfn[0]
        T = choose_stop(r, a, target, (target - 4.0, target + 8.0))
        if T is None or (r.plant and r.plant["t"] < T + PLANT_AFTER):
            continue
        A = attackers_at(r, a, T, reg)
        if len(A) < ALIVE:
            continue
        D = attackers_at(r, d, T, reg)
        ca = Counter(p["super"] for p in A)
        planted = bool(r.plant and r.plant["at"])
        end = min(r.plant["t"] if r.plant else ROUND_CLOCK, T + STAY_AFTER)
        s = series_index[r.series]
        for q, spot in reg.sites.items():
            here = [p for p in D if p["super"] == q]
            if ca.get(q) or not here:
                continue
            g = min(here, key=lambda p: math.hypot(p["x"] - spot[0], p["y"] - spot[1]))
            dead = dead_by(r, g["pid"], end)
            pos = None if dead else position_at(r.tracks.get(g["pid"], []), end)
            rows.append({
                "r": r, "map": r.map, "series": r.series, "n": r.number, "start": s["scheduled_start"],
                "day": local_day(s["scheduled_start"], s["event"]), "a": a, "d": d,
                "attack": display_team(r.team_names.get(a, a)), "defend": display_team(r.team_names.get(d, d)),
                "T": T, "end": end, "look": A, "q": q, "guard": g, "here": len(here), "mid": ca.get("Mid", 0), "c": ca,
                # None when the defender died before `end`: neither stayed nor left
                "stayed": None if dead else (pos is not None and reg.of(pos[1], pos[2])[0] == q),
                "planted": planted, "site": reg.site(r.plant["at"]) if planted else None,
            })
    return rows


def maps_with_mid(rows: list[dict]) -> list[str]:
    return sorted({x["map"] for x in rows if x["mid"]})


def pick_rounds(rows: list[dict], letters: dict[str, dict[str, list[float]]]) -> list[dict]:
    """The drill rounds: planted, on a map with a mid, one quiet side each (fewest defenders on it,
    then the letter further left on the map), in play order."""
    mids = set(maps_with_mid(rows))
    by_round: dict[tuple, list[dict]] = defaultdict(list)
    for x in rows:
        if x["map"] in mids and x["planted"]:
            by_round[(x["start"], x["series"], x["map"], x["n"])].append(x)
    return [min(v, key=lambda x: (x["here"], letters[x["map"]][x["q"]][0])) for _, v in sorted(by_round.items())]


def did(x: dict) -> str:
    return "died" if x["stayed"] is None else "stayed" if x["stayed"] else "left"


def by_mid(rows: list[dict], hit) -> list[list[int]]:
    """[[hits, rounds]] for the three mid groups, in order: none, one or two, three or more."""
    out = {k: [0, 0] for k in GROUPS}
    for x in rows:
        v = hit(x)
        if v is None:
            continue
        g = out[mid_group(x["mid"] if "mid" in x else x["c"].get("Mid", 0))]
        g[0] += bool(v)
        g[1] += 1
    return [out[k] for k in GROUPS]


def came_by_mid(x: dict, field_rows: list[dict]) -> dict:
    """For this round's quiet site: earlier planted rounds (the drill field, earlier matches only)
    with that site quiet, and how often they planted it anyway, overall and by mid."""
    e = [y for y in field_rows if y["start"] < x["start"] and not y["c"].get(x["q"])]
    q = x["q"]
    return {"all": [sum(y["site"] == q for y in e), len(e)],
            "byMid": by_mid(e, lambda y: y["site"] == q),
            "matches": len({y["series"] for y in e})}


def pros_by_mid(x: dict, rows: list[dict]) -> list[list[int]]:
    """For this round's quiet site: in earlier matches, how often the nearest defender stayed, by mid.
    Rounds without a plant count, so there are more of these than of `came_by_mid`."""
    return by_mid([y for y in rows if y["map"] == x["map"] and y["q"] == x["q"] and y["start"] < x["start"]],
                  lambda y: y["stayed"])


def stay_sessions(picks: list[dict], focus: str, first: tuple[str, str, str, str]) -> list[dict]:
    """One team's attack on one map in one match; more than STAY_SESSION_MAX rounds are split as evenly
    as possible. `first` (attack, defend, map, day) leads; then every session `focus` defended, in date
    order; then the rest by attacking team, map and date."""
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for x in picks:
        groups[(x["start"], x["series"], x["map"], x["attack"], x["defend"])].append(x)
    out = []
    for (start, series, name, attack, defend), mine in groups.items():
        mine = sorted(mine, key=lambda x: x["n"])
        k = math.ceil(len(mine) / STAY_SESSION_MAX)
        sizes = [len(mine) // k + (1 if i < len(mine) % k else 0) for i in range(k)]
        at = 0
        day = mine[0]["day"]
        for i, n in enumerate(sizes):
            base = slug(f"stay {attack} v {defend} {name} {day}")
            out.append({"id": base if k == 1 else f"{base}-{i + 1}", "kind": "stay", "map": name, "attack": attack,
                        "defend": defend, "date": day, "start": start, "part": i + 1, "parts": k,
                        "public": (attack, defend, name, day) == first, "drills": mine[at:at + n]})
            at += n

    def order(s):
        lead = (s["attack"], s["defend"], s["map"], s["date"]) == first
        mine = s["defend"] == focus
        return (not lead, not mine, "" if mine else s["attack"].lower(), "" if mine else s["map"], s["start"], s["part"])

    return sorted(out, key=order)


def stay_block(x: dict, field_rows: list[dict], rows: list[dict]) -> dict:
    """What a stay round's file carries on top of a drill's."""
    g = x["guard"]
    return {
        "site": x["q"],
        "here": x["here"],
        "you": {"id": g["pid"], "name": g["name"]},
        "mid": x["mid"],
        "group": GROUPS.index(mid_group(x["mid"])),
        "did": did(x),
        # what that defender really did is read at this moment: STAY_AFTER s after the stop, or at the plant
        "at": round(x["end"], 2),
        **came_by_mid(x, field_rows),
        "prosByMid": pros_by_mid(x, rows),
    }
