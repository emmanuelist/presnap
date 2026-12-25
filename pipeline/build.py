"""Build drills, sessions and map files from local GRID data.

    STL_DATA_DIR=../stl-hackathon-2026-grid-starter python3 -I pipeline/build.py

Writes to PRESNAP_OUT_DIR (default ../presnap-derived), which is outside the
repo. The web app's dev server reads it from there; nothing lands in git.

The evidence is every team's: for a round, the earlier rounds are every
planted attack round on the same map from matches scheduled before it, each
frozen at its own recorded stop. The drill rule picks drills from every
team's attack rounds; it never looks at how the round ended.
"""
from __future__ import annotations

import base64
import bisect
import heapq
import re
import json
import math
import sys
import unicodedata
from datetime import datetime
from zoneinfo import ZoneInfo
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grid import Round, read_csv  # noqa: E402
from parse import load_top_rounds  # noqa: E402
from letters import letter_spots  # noqa: E402
from paths import DATA, OUT  # noqa: E402

ROUND_CLOCK = 100.0  # VALORANT action phase, seconds
# GRID positions in the first seconds after barrier drop arrive ahead of the
# clock: attackers show up past the lobbies sooner than anyone can run there.
# By ~10 s the depth matches running speed from spawn, so the tape starts here.
TAPE_START = 10.0
LOOKALIKES = 7
# The tape stops on a moment the feed recorded, as close to STOP_TARGET after
# barrier drop as it can, where every living attacker has a real position.
STOP_TARGET, STOP_WINDOW, STOP_NEAR = 20.0, (16.0, 28.0), 0.75
# An earlier round counts as evidence when, at its own stop, at least ALIVE
# attackers were alive and its plant came at least PLANT_AFTER s later.
ALIVE, PLANT_AFTER = 4, 8.0
# The drill rule. It never looks at how the round ended.
RULE = {"agree": 6, "earlier_rounds": 40, "earlier_matches": 5, "buy": (25, 35), "alive": ALIVE, "plant_after": PLANT_AFTER}
# Sessions: the opening three are matches chosen by hand (the rounds never are).
# (attacking team, defending team, map, local date). Call the site on Split, stay or leave on
# Ascent as Cloud9, call the site on Lotus as Cloud9. Ascent's call-the-site session is not in
# the opening: after the stay session it would give its answers away.
FIRST_SESSIONS = [
    ("G2 Esports", "MIBR", "split", "2025-05-03"),
    ("NRG", "Cloud9", "lotus", "2025-08-29"),
]
FIRST_STAY = ("G2 Esports", "Cloud9", "ascent", "2025-08-17")
FOCUS_DEFENDER = "Cloud9"  # then every other match this team defended, in date order
SESSION_MAX = 7
GRID_CELLS = 192
FINE_CELLS = 384  # sharper traffic texture for the freeze screen's slab

CALLOUTS_URL = "https://valorant-api.com/v1/maps"


# ── map geometry ────────────────────────────────────────────────────────────

def map_meta(name: str) -> dict:
    """Callouts and minimap transform from valorant-api.com (community API
    built from game files). Cached outside the repo."""
    cache = OUT / "cache" / "valorant-api-maps.json"
    if not cache.exists():
        cache.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(CALLOUTS_URL, timeout=30) as r:
            cache.write_bytes(r.read())
    data = json.loads(cache.read_text())["data"]
    m = next(m for m in data if m["mapUrl"].rstrip("/").split("/")[-1].lower() == name.lower()
             or m["displayName"].lower() == name.lower())
    return m


class Frame:
    """Game units -> [0,1] screen space: the minimap transform, rotated so
    the attacker spawn sits at the bottom of the screen."""

    def __init__(self, m: dict):
        self.m = m
        spawn = next(c for c in m["callouts"] if c["superRegionName"] == "Attacker Side")["location"]
        best = None
        for k in range(4):
            self.k = k
            y = self(spawn["x"], spawn["y"])[1]
            if best is None or y > best[0]:
                best = (y, k)
        self.k = best[1]

    def __call__(self, x: float, y: float) -> tuple[float, float]:
        u = y * self.m["xMultiplier"] + self.m["xScalarToAdd"]
        v = x * self.m["yMultiplier"] + self.m["yScalarToAdd"]
        for _ in range(self.k):  # rotate 90° clockwise about the centre
            u, v = 1 - v, u
        return u, v


def walkable_grid(rounds: list[Round], frame: Frame, n: int = GRID_CELLS) -> tuple[list[int], int]:
    """Where players have actually stood: every position sample, plus the
    straight line between samples under 1.5 s apart. This is the map."""
    hits = [0] * (n * n)
    samples = 0

    def mark(u: float, v: float) -> None:
        i, j = int(u * n), int(v * n)
        if 0 <= i < n and 0 <= j < n:
            hits[j * n + i] += 1

    for r in rounds:
        for tr in r.tracks.values():
            prev = None
            for t, x, y in tr:
                u, v = frame(x, y)
                samples += 1
                mark(u, v)
                if prev and t - prev[0] <= 1.5:
                    pu, pv = prev[1], prev[2]
                    steps = int(max(abs(u - pu), abs(v - pv)) * n * 2)
                    if steps <= n // 6:
                        for s in range(1, steps):
                            f = s / steps
                            mark(pu + (u - pu) * f, pv + (v - pv) * f)
                prev = (t, u, v)
        for a in r.abilities:
            if a["at"]:
                mark(*frame(*a["at"]))
    return hits, samples


def main_floor(hits: list[int], n: int) -> list[int]:
    """Only the piece that holds most of the floor: cells within the floor's closing reach of each other
    (2 cells at 192, as src/table/slab.ts closes it) are one piece. For maps only Game Changers plays
    (Summit), where a few stray positions stand off the map as a loose piece."""
    reach = max(1, round(2 * n / 192))
    on = [k for k in range(n * n) if hits[k]]
    piece = {}
    pieces = []
    for k in on:
        if k in piece:
            continue
        stack, comp = [k], []
        piece[k] = len(pieces)
        while stack:
            c = stack.pop()
            comp.append(c)
            i, j = c % n, c // n
            for dj in range(-reach, reach + 1):
                for di in range(-reach, reach + 1):
                    a, b = i + di, j + dj
                    q = b * n + a
                    if 0 <= a < n and 0 <= b < n and hits[q] and q not in piece:
                        piece[q] = len(pieces)
                        stack.append(q)
        pieces.append(comp)
    big = max(range(len(pieces)), key=lambda p: sum(hits[c] for c in pieces[p]), default=None)
    return [h if piece.get(k) == big else 0 for k, h in enumerate(hits)]


def encode_grid(hits: list[int], n: int) -> str:
    """Log-scaled density, one byte per cell, base64."""
    top = max(hits) or 1
    b = bytes(min(255, int(255 * math.log1p(h) / math.log1p(top))) for h in hits)
    return base64.b64encode(b).decode()


# ── round features ──────────────────────────────────────────────────────────

def position_at(track: list, t: float):
    prev = None
    for s in track:
        if s[0] > t:
            break
        prev = s
    return prev


def dead_by(r: Round, pid: str, t: float) -> bool:
    return any(k.get("victim") == pid and k["t"] <= t for k in r.kills)


class Regions:
    def __init__(self, m: dict):
        self.c = [(c["superRegionName"], c["regionName"], c["location"]["x"], c["location"]["y"]) for c in m["callouts"]]
        self.sites = {c[0]: (c[2], c[3]) for c in self.c if c[1] == "Site"}

    def of(self, x: float, y: float) -> tuple[str, str]:
        c = min(self.c, key=lambda c: (c[2] - x) ** 2 + (c[3] - y) ** 2)
        return c[0], c[1]

    def site(self, xy) -> str:
        return min(self.sites, key=lambda s: (self.sites[s][0] - xy[0]) ** 2 + (self.sites[s][1] - xy[1]) ** 2)


def attackers_at(r: Round, team: str, t: float, reg: Regions) -> list[dict]:
    out = []
    for pid, p in r.players.items():
        if p.team != team or dead_by(r, pid, t):
            continue
        q = position_at(r.tracks.get(pid, []), t)
        if q:
            sup, name = reg.of(q[1], q[2])
            out.append({"pid": pid, "name": p.name, "x": q[1], "y": q[2], "super": sup, "region": name})
    return out


def chamfer(a: list[tuple[float, float]], b: list[tuple[float, float]]) -> float:
    """Symmetric mean nearest-player distance between two sets of positions (game units)."""
    def f(A, B):
        return sum(min(math.hypot(p[0] - q[0], p[1] - q[1]) for q in B) for p in A) / len(A)
    return f(a, b) + f(b, a)



def death_time(r: Round, pid: str) -> float:
    return min((k["t"] for k in r.kills if k.get("victim") == pid), default=math.inf)


def choose_stop(r: Round, team: str, target: float = STOP_TARGET, window: tuple[float, float] = STOP_WINDOW) -> float | None:
    """The recorded moment nearest `target` (inside `window`) at which every
    living attacker has a real position sample within STOP_NEAR seconds."""
    lo, hi = window
    att = [pid for pid, p in r.players.items() if p.team == team]
    times = {pid: sorted(s[0] for s in r.tracks.get(pid, [])) for pid in att}
    death = {pid: death_time(r, pid) for pid in att}

    def near(ts_: list[float], t: float) -> float:
        i = bisect.bisect_left(ts_, t)
        return min((abs(ts_[j] - t) for j in (i - 1, i) if 0 <= j < len(ts_)), default=math.inf)

    for t in sorted({t for pid in att for t in times[pid] if lo <= t <= hi}, key=lambda t: (abs(t - target), t)):
        if all(near(times[pid], t) <= STOP_NEAR for pid in att if death[pid] > t):
            return t
    return None


# ── names and labels ────────────────────────────────────────────────────────

def fix_names(rounds: list[Round]) -> None:
    """Some feeds carry placeholder names ("Player 1"); rosters.csv has the real ones."""
    names = {(x["series_id"], x["player_id"]): x["player_name"] for x in read_csv(DATA / "meta" / "rosters.csv") if x["title"] == "val"}
    for r in rounds:
        for p in r.players.values():
            p.name = names.get((r.series, p.id), p.name)


def outcome(r: Round, team: str) -> dict:
    if r.explode is not None:
        how = "detonated"
    elif r.defuse is not None:
        how = "defused"
    elif r.end is not None and r.end >= ROUND_CLOCK - 0.5 and r.plant is None:
        how = "time"
    else:
        how = "elimination"
    return {"winner": r.winner, "attackersWon": r.winner == team, "how": how, "end": r.end}


def display_team(name: str) -> str:
    """The feed numbers some teams as broadcast ("MIBR (1)"); show the team's name."""
    return re.sub(r" \(\d+\)$", "", name)


def local_day(start: str, event: str) -> str:
    """The date where the match was played: Masters Toronto in Toronto, VCT Americas in Los
    Angeles. The UTC start still orders matches and decides "earlier"; this is only what we show."""
    zone = ZoneInfo("America/Toronto" if "Masters Toronto" in event else "America/Los_Angeles")
    return datetime.fromisoformat(start.replace("Z", "+00:00")).astimezone(zone).date().isoformat()


def round_label(r: Round, series_index: dict, team: str) -> dict:
    s = series_index[r.series]
    opp = next(t for t in r.sides if t != team)
    return {"series": r.series, "round": r.number, "opponent": display_team(r.team_names.get(opp, opp)),
            "event": s["event"], "stage": s["stage"], "date": local_day(s["scheduled_start"], s["event"])}


def favourite_score(counts: Counter, site: str) -> float:
    """Always guessing the site they had planted most: 1 if it is the real
    site, 0 if not, and 1/k when k sites tie for most and the real site is
    one of them (a fair coin among the tied sites)."""
    if not counts:
        return 0.0
    top = max(counts.values())
    tied = [s for s, n in counts.items() if n == top]
    return 1 / len(tied) if site in tied else 0.0




# ── the evidence: every team's planted attack rounds, each at its own stop ──────

def field(rounds: list[Round], series_index: dict, target: float = STOP_TARGET) -> dict[str, list[dict]]:
    """Per map, every round that can be evidence, in the order the rounds were
    parsed (series.csv order). `target` is seconds after barrier drop (20 = 1:20 on
    the round clock); the stop is searched from 4 s before it to 8 s after. A round counts when the attackers planted, it
    has a recorded stop, at least ALIVE attackers were alive there, and the
    plant came at least PLANT_AFTER s after it."""
    out: dict[str, list[dict]] = defaultdict(list)
    regs: dict[str, Regions | None] = {}
    for r in rounds:
        if not r.map or not r.plant or not r.plant["at"]:
            continue
        if r.map not in regs:
            try:
                regs[r.map] = Regions(map_meta(r.map))
            except StopIteration:  # a map the callout API doesn't know
                regs[r.map] = None
        reg = regs[r.map]
        team = r.plant["team"]
        if not reg or r.sides.get(team) != "attacker":
            continue
        T = choose_stop(r, team, target, (target - 4.0, target + 8.0))
        if T is None or r.plant["t"] < T + PLANT_AFTER:
            continue
        look = attackers_at(r, team, T, reg)
        if len(look) < ALIVE:
            continue
        out[r.map].append({
            "r": r, "map": r.map, "team": team, "series": r.series, "n": r.number,
            "start": series_index[r.series]["scheduled_start"],
            "day": local_day(series_index[r.series]["scheduled_start"], series_index[r.series]["event"]),
            "site": reg.site(r.plant["at"]), "T": T, "look": look,
            "P": [(p["x"], p["y"]) for p in look], "c": Counter(p["super"] for p in look), "buy": r.freeze,
        })
    return dict(out)


def count_them(x: dict, earlier: list[dict], sites: list[str]) -> dict[str, dict]:
    """For each site: the earlier rounds with the same number of living attackers
    on that side at the stop (4 and 5 count together), and how many planted there."""
    out = {}
    for q in sites:
        here = min(x["c"].get(q, 0), 4)
        same = [y for y in earlier if min(y["c"].get(q, 0), 4) == here]
        out[q] = {"there": x["c"].get(q, 0), "planted": sum(y["site"] == q for y in same), "of": len(same)}
    return out


def count_pick(x: dict, earlier: list[dict], sites: list[str]) -> str:
    """The count's own call: the site whose same-count rounds planted there most
    often (add-one smoothed); ties go to the first site in name order."""
    p = {}
    for q in sites:
        here = min(x["c"].get(q, 0), 4)
        same = [y for y in earlier if min(y["c"].get(q, 0), 4) == here]
        p[q] = (sum(y["site"] == q for y in same) + 1) / (len(same) + len(sites))
    return max(p, key=p.get)


def backtest(F: dict[str, list[dict]]) -> tuple[list[dict], dict]:
    """The method on every testable round, not only the drills. A round is
    testable when it has at least RULE["earlier_rounds"] earlier rounds from
    RULE["earlier_matches"] matches. Nothing here looks at the result except the score."""
    rows = []
    for name, V in F.items():
        sites = sorted({y["site"] for y in V})
        for x in V:
            e = [y for y in V if y["start"] < x["start"]]
            if len(e) < RULE["earlier_rounds"] or len({y["series"] for y in e}) < RULE["earlier_matches"]:
                continue
            near = heapq.nsmallest(LOOKALIKES, e, key=lambda y: chamfer(x["P"], y["P"]))
            site, agree = Counter(y["site"] for y in near).most_common(1)[0]
            oc = Counter(y["site"] for y in e)
            rows.append({
                "x": x, "near": near, "earlier": e, "sites": sites, "map": name, "series": x["series"], "round": x["n"],
                "team": x["team"], "start": x["start"], "day": x["day"], "site": x["site"], "call": site, "agree": agree,
                "right": site == x["site"], "count": count_pick(x, e, sites) == x["site"],
                "fav": favourite_score(oc, x["site"]), "tie": sum(1 for n in oc.values() if n == max(oc.values())) > 1,
                "drill": agree >= RULE["agree"] and bool(x["buy"]) and RULE["buy"][0] <= x["buy"] <= RULE["buy"][1],
            })

    def score(rs):
        return {"right": sum(x["right"] for x in rs), "of": len(rs), "matches": len({x["series"] for x in rs}),
                # a plain count of attackers on each side, and always guessing the usual site (ties split evenly)
                "counting": sum(x["count"] for x in rs), "favourite": sum(x["fav"] for x in rs), "ties": sum(x["tie"] for x in rs)}
    drills = [x for x in rows if x["drill"]]
    return rows, {
        "testable": score(rows),
        "sure": {**score([x for x in rows if x["agree"] >= RULE["agree"]]), "agree": RULE["agree"]},
        "unsure": score([x for x in rows if x["agree"] < RULE["agree"]]),
        "drills": score(drills),
        "byMap": {m: score([x for x in drills if x["map"] == m]) for m in sorted({x["map"] for x in drills})},
        "rule": RULE,
    }


# ── drill ───────────────────────────────────────────────────────────────────

def team_name(r: Round, team: str) -> str:
    return display_team(r.team_names.get(team, team))


def round_file(r: Round, team: str, T: float, look: list[dict], sites: list[str], start: str,
               series_index: dict, did: str, session: str | None) -> dict:
    """What every drill's file carries, whichever question it asks: the tape, the stop, the plant,
    the result, and where everyone was at the stop."""
    m = map_meta(r.map)
    frame, reg = Frame(m), Regions(m)
    opp = next(t for t in r.sides if t != team)
    c = Counter(p["super"] for p in look)

    def pt(xy):
        return [round(v, 4) for v in frame(*xy)] if xy else None

    # where everyone is at the stop: living attackers by side, the quiet sites,
    # and the defenders on each side by name
    defenders: dict[str, list[str]] = defaultdict(list)
    for pid, p in r.players.items():
        if p.team != opp or dead_by(r, pid, T):
            continue
        q = position_at(r.tracks.get(pid, []), T)
        if q:
            defenders[reg.of(q[1], q[2])[0]].append(p.name)
    at_stop = {
        "there": {q: c.get(q, 0) for q in [*sites, "Mid"]},
        "quiet": [q for q in sites if not c.get(q)],
        "defenders": {k: sorted(v) for k, v in sorted(defenders.items())},
    }
    players = [{"id": pid, "name": p.name, "agent": p.agent, "team": p.team,
                "side": "attack" if r.sides.get(p.team) == "attacker" else "defend"} for pid, p in r.players.items()]
    end = r.end or max(tr[-1][0] for tr in r.tracks.values())

    def trim(tr):
        """Keep samples in [TAPE_START, end], starting exactly at TAPE_START."""
        before = [s for s in tr if s[0] <= TAPE_START]
        after = [s for s in tr if TAPE_START < s[0] <= end]
        if before and after:
            (t0, x0, y0), (t1, x1, y1) = before[-1], after[0]
            f = (TAPE_START - t0) / (t1 - t0)
            head = [(TAPE_START, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f)]
        else:
            head = [(TAPE_START, *before[-1][1:])] if before else []
        return [[round(t, 2), *pt((x_, y_))] for t, x_, y_ in head + after]

    game_no = next((int(g["game_number"]) for g in GAMES.get(r.series, []) if g["game_id"] == r.game), None)
    return {
        "id": did,
        "session": session,
        "map": r.map,
        "mapName": m["displayName"],
        "attack": {"id": team, "name": team_name(r, team)},
        "defend": {"id": opp, "name": team_name(r, opp)},
        "source": {**round_label(r, series_index, team), "game": game_no, "start": start,
                   "score": {"attack": r.score_before.get(team, 0), "defend": r.score_before.get(opp, 0)},
                   "loadout": {"attack": r.loadout.get(team, 0), "defend": r.loadout.get(opp, 0)}},
        "tapeStart": TAPE_START,
        "freezeAt": T,
        "roundClock": ROUND_CLOCK,
        "end": end,
        "players": players,
        "tracks": {pid: trim(tr) for pid, tr in r.tracks.items()},
        "kills": [{"t": k["t"], "killer": k["killer"], "victim": k["victim"], "weapon": k["weapon"], "at": pt(k["at"])}
                  for k in r.kills if "victim" in k],
        "abilities": [{"t": a["t"], "player": a["player"], "ability": a["ability"], "at": pt(a["at"])}
                      for a in r.abilities if a["at"] and TAPE_START <= a["t"] <= end],
        "plant": {"t": r.plant["t"], "player": r.plant["player"], "site": reg.site(r.plant["at"]), "at": pt(r.plant["at"])},
        "outcome": outcome(r, team),
        "lookAtFreeze": [{"name": p["name"], "where": f'{p["super"]} {p["region"]}'} for p in look],
        "atStop": at_stop,
    }


def build_drill(row: dict, series_index: dict, did: str, session: str | None) -> dict:
    x, r, team = row["x"], row["x"]["r"], row["team"]
    m = map_meta(row["map"])
    frame = Frame(m)
    T, look, sites = x["T"], x["look"], row["sites"]
    e, near = row["earlier"], row["near"]

    def pt(xy):
        return [round(v, 4) for v in frame(*xy)] if xy else None

    lookalikes = [{
        **round_label(y["r"], series_index, y["team"]),
        "attack": team_name(y["r"], y["team"]),
        "site": y["site"],
        # each earlier round is frozen at its own recorded stop
        "stop": round(y["T"], 2),
        "positions": [pt((p["x"], p["y"])) for p in y["look"]],
        # where that round's spike really went down (the reveal lands a chip here)
        "plant": {"at": pt(y["r"].plant["at"]), "t": round(y["r"].plant["t"], 2)},
        "distance": round(chamfer(x["P"], y["P"])),
    } for y in near]

    checks = {
        "agree": row["agree"] >= RULE["agree"],
        "earlierRounds": len(e) >= RULE["earlier_rounds"] and len({y["series"] for y in e}) >= RULE["earlier_matches"],
        "buy": bool(x["buy"]) and RULE["buy"][0] <= x["buy"] <= RULE["buy"][1],
        "alive": len(look) >= RULE["alive"],
        "plantAfter": r.plant["t"] >= T + RULE["plant_after"],
    }
    assert all(checks.values()), f"{did} fails the drill rule: {checks}"
    selection = {"passes": True, "checks": checks, "agree": row["agree"], "of": len(near), "rule": RULE,
                 "earlierRounds": len(e), "earlierMatches": len({y["series"] for y in e}),
                 "matches": len({y["series"] for y in near}), "own": sum(y["team"] == team for y in near),
                 "byMatch": dict(Counter(y["series"] for y in near))}

    base = Counter(y["site"] for y in e)

    return {
        **round_file(r, team, T, look, sites, x["start"], series_index, did, session),
        "evidence": {
            # every team's earlier plants on this map that can be evidence
            "baseRate": {"counts": dict(base), "rounds": len(e), "series": len({y["series"] for y in e})},
            "rule": None,
            "countThem": count_them(x, e, sites),
            "lookalikes": lookalikes,
            "tell": None,
            "earlier": sorted({y["series"] for y in e}, key=lambda k: series_index[k]["scheduled_start"]),
        },
        "selection": selection,
        "method": {
            "pool": f"every team's planted attack rounds on {m['displayName']} from {len({y['series'] for y in e})} earlier matches",
            "excluded": "rounds with no plant, rounds with fewer than 4 attackers alive at their stop, and rounds whose plant came less than 8 s after it",
            "stop": f"the recorded moment nearest {STOP_TARGET:.0f} s after barrier drop ({STOP_WINDOW[0]:.0f}-{STOP_WINDOW[1]:.0f} s) at which every living attacker has a real position within {STOP_NEAR} s; each earlier round at its own",
            "site": "the site callout nearest the plant position",
            "regions": "each player is placed at the nearest named callout",
            "positions": "GRID samples positions when events happen (about once a second, sometimes several seconds apart); dots move in straight lines between samples",
            "start": f"in the first seconds after barrier drop the feed reports positions players can't have reached yet, so the tape starts {TAPE_START:.0f} s in, once positions match running speed from spawn",
        },
    }


def slug(s: str) -> str:
    """For links: letters kept as plain ASCII (KRÜ -> kru), everything else a hyphen."""
    plain = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")


def make_sessions(drills: list[dict]) -> list[dict]:
    """Group the rule's drills into sessions, in play order. Each drill carries
    attack, defend, map, series, round and start (scheduled start, ISO).
    1. the hand-picked matches in FIRST_SESSIONS (public: the hosted demo carries only these);
    2. every other match FOCUS_DEFENDER defended, in date order, one session per match and map;
    3. the rest by attacking team, then map, then date, in near-equal sessions of at most SESSION_MAX.
    """
    left = sorted(drills, key=lambda d: (d["start"], d["round"]))
    out = []

    def match_session(ds: list[dict], public: bool) -> dict:
        d = ds[0]
        return {"id": slug(f"{d['attack']} v {d['defend']} {d['map']} {d['day']}"), "kind": "match",
                "map": d["map"], "attack": d["attack"], "defend": d["defend"], "date": d["day"],
                "public": public, "drills": ds}

    for attack, defend, name, date in FIRST_SESSIONS:
        mine = [d for d in left if d["attack"] == attack and d["defend"] == defend and d["map"] == name and d["day"] == date]
        if not mine:
            raise SystemExit(f"no drills for the session {attack} v {defend}, {name}, {date}")
        left = [d for d in left if d not in mine]
        out.append(match_session(mine, True))
    games: dict[tuple, list[dict]] = defaultdict(list)
    for d in left:
        if d["defend"] == FOCUS_DEFENDER:
            games[(d["start"], d["series"], d["map"])].append(d)
    for k in sorted(games):
        out.append(match_session(games[k], False))
    left = [d for d in left if d["defend"] != FOCUS_DEFENDER]
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for d in left:
        groups[(d["attack"].lower(), d["map"])].append(d)
    for (team, name), mine in sorted(groups.items()):
        k = math.ceil(len(mine) / SESSION_MAX)
        sizes = [len(mine) // k + (1 if i < len(mine) % k else 0) for i in range(k)]
        at = 0
        for i, n in enumerate(sizes):
            part = mine[at:at + n]
            out.append({"id": slug(f"{part[0]['attack']} {name} {i + 1}"), "kind": "team", "map": name,
                        "attack": part[0]["attack"], "part": i + 1, "parts": k, "public": False, "drills": part})
            at += n
    return out


def play_order(call: list[dict], stay: list[dict]) -> list[dict]:
    """The opening: call the site (Split), stay or leave (Ascent), call the site (Lotus). Then every
    other call-the-site session, then every other stay-or-leave session, each in its own order."""
    k = len(FIRST_SESSIONS)
    return [call[0], stay[0], *call[1:k], *call[k:], *stay[1:]]


def build_map(name: str, rounds: list[Round], main_only: bool = False) -> dict:
    m = map_meta(name)
    frame = Frame(m)
    on_map = [r for r in rounds if r.map == name]
    hits, samples = walkable_grid(on_map, frame)
    fine, _ = walkable_grid(on_map, frame, FINE_CELLS)
    if main_only:  # loose pieces off the main floor are dropped (maps only Game Changers plays)
        hits, fine = main_floor(hits, GRID_CELLS), main_floor(fine, FINE_CELLS)
    sites, callouts = [], []
    for c in m["callouts"]:
        u, v = frame(c["location"]["x"], c["location"]["y"])
        item = {"super": c["superRegionName"], "region": c["regionName"], "at": [round(u, 4), round(v, 4)]}
        (sites if c["regionName"] == "Site" else callouts).append(item)
    out = {
        "map": name,
        "name": m["displayName"],
        "grid": {"n": GRID_CELLS, "data": encode_grid(hits, GRID_CELLS)},
        "fine": {"n": FINE_CELLS, "data": encode_grid(fine, FINE_CELLS)},
        "sites": sites,
        "callouts": callouts,
        "provenance": {"samples": samples, "rounds": len(on_map), "series": len({r.series for r in on_map}),
                       "callouts": "valorant-api.com (community API built from game files)"},
    }
    # every real plant on this map, any team: where the chips will stack
    reg = Regions(m)
    plants = [(reg.site(r.plant["at"]), *frame(*r.plant["at"])) for r in on_map if r.plant and r.plant["at"]]
    spots = letter_spots(out, plants)
    for s in sites:
        s["letter"] = list(spots[s["super"]])
    return out



# ── quiet sites ─────────────────────────────────────────────────────────────
# A site is quiet at the stop when no living attacker's nearest callout belongs to it.

_MAPS: dict[str, dict] = {}


def map_file(name: str, rounds: list[Round]) -> dict:
    """The map's file, built once per run."""
    if name not in _MAPS:
        _MAPS[name] = build_map(name, [r for r in rounds if r.map == name])
    return _MAPS[name]


def letter_spots_of(name: str, rounds: list[Round]) -> dict[str, list[float]]:
    """Each site's fixed letter spot on this map (screen units), from the map's file."""
    return {s["super"]: s["letter"] for s in map_file(name, rounds)["sites"]}


CLOCKS = ["1:30", "1:20", "1:10", "1:00", "0:50", "0:40"]


def clock_target(clock: str) -> float:
    m, sec = clock.split(":")
    return ROUND_CLOCK - (int(m) * 60 + int(sec))


def mid_group(n: int) -> str:
    return "none" if n == 0 else "one or two" if n <= 2 else "three or more"


def quiet_table(fields: dict[str, dict[str, list[dict]]]) -> dict:
    """{map: {site: {clock: [planted there anyway, quiet rounds]}}}, and at 1:20 who had mid."""
    table: dict = {}
    by_mid: dict = {}
    for clock, F in fields.items():
        for name, V in F.items():
            for q in sorted({y["site"] for y in V}):
                Q = [y for y in V if not y["c"].get(q)]
                table.setdefault(name, {}).setdefault(q, {})[clock] = [sum(y["site"] == q for y in Q), len(Q)]
                if clock == "1:20" and any(y["c"].get("Mid") for y in V):
                    cell = by_mid.setdefault(f"{name} {q}", {g: [0, 0] for g in ("none", "one or two", "three or more")})
                    for y in Q:
                        g = cell[mid_group(y["c"].get("Mid", 0))]
                        g[0] += y["site"] == q
                        g[1] += 1
    return {"table": table, "byMid": by_mid}


def quiet_rows(name: str, fields: dict[str, dict[str, list[dict]]]) -> dict:
    """Every planted round on one map at each clock time: when its match was, where the spike went,
    the attackers per side, and where each attacker stood. Screen units, three decimals."""
    frame = Frame(map_meta(name))
    pt = lambda x, y: [round(v, 3) for v in frame(x, y)]
    out = {}
    for clock, F in fields.items():
        out[clock] = [{"s": y["series"], "w": y["start"], "site": y["site"], "c": dict(y["c"]),
                       "plant": pt(*y["r"].plant["at"]), "P": [pt(x, yy) for x, yy in y["P"]]} for y in F.get(name, [])]
    return {"map": name, "clocks": out}


def drill_id(d: dict) -> str:
    return f"{d['map']}-{d['series']}-r{d['round']}"


GAMES: dict[str, list[dict]] = defaultdict(list)


def main() -> None:
    rounds = load_top_rounds()
    fix_names(rounds)
    series_index = {s["series_id"]: s for s in read_csv(DATA / "val" / "series.csv")}
    for g in read_csv(DATA / "meta" / "games.csv"):
        if g["session_valid"] == "True":
            GAMES[g["series_id"]].append(g)
    out = OUT / "derived"
    out.mkdir(parents=True, exist_ok=True)

    F = field(rounds, series_index)
    rows, method = backtest(F)
    for k in ("testable", "sure", "unsure", "drills"):
        print(f"  {k:9} {method[k]}")
    drills = [x for x in rows if x["drill"]]
    for x in drills:
        r = x["x"]["r"]
        x["attack"] = team_name(r, x["team"])
        x["defend"] = team_name(r, next(t for t in r.sides if t != x["team"]))
    sessions = make_sessions(drills)

    # the second drill, stay or leave: one quiet side per planted round on a map with a mid
    import stay as S
    guards = S.guard_rows(rounds, series_index)
    letters = {name: {q: spot[0:2] for q, spot in letter_spots_of(name, rounds).items()} for name in S.maps_with_mid(guards)}
    picks = S.pick_rounds(guards, letters)
    stay_sessions = S.stay_sessions(picks, FOCUS_DEFENDER, FIRST_STAY)
    print(f"  stay      {len(picks)} rounds in {len(stay_sessions)} sessions, {sum(x['defend'] == FOCUS_DEFENDER for x in picks)} as {FOCUS_DEFENDER}")

    # quiet sites at six clock times (1:20 is the drill field itself)
    fields = {c: (F if c == "1:20" else field(rounds, series_index, clock_target(c))) for c in CLOCKS}
    quiet = quiet_table(fields)
    # 130 matches provided; one (Paper Rex v Gen.G) has no valid game, so 129 have rounds
    quiet["caption"] = f"{len({r.series for r in rounds})} matches: VCT Americas 2025, Masters Toronto"
    quiet["clocks"] = CLOCKS
    (out / "quiet.json").write_text(json.dumps(quiet, separators=(",", ":")))
    for name in sorted(F):
        (out / f"quiet-{name}.json").write_text(json.dumps(quiet_rows(name, fields), separators=(",", ":")))

    # every map, with the floor from every team's movement in every match
    for name in sorted(F):
        (out / f"map-{name}.json").write_text(json.dumps(map_file(name, rounds), separators=(",", ":")))

    index, keep = [], set()
    for ss in sessions:
        ids = []
        for row in ss["drills"]:
            did = drill_id(row)
            d = build_drill(row, series_index, did, ss["id"])
            name = f"drill-{did}.json"
            (out / name).write_text(json.dumps(d, separators=(",", ":")))
            keep.add(name)
            ids.append(did)
            index.append({"id": did, "kind": "call", "session": ss["id"], "map": d["map"], "attack": d["attack"]["name"],
                          "defend": d["defend"]["name"], "round": d["source"]["round"], "date": d["source"]["date"],
                          "score": d["source"]["score"], "right": row["right"]})
        ss["drills"] = ids
    for ss in stay_sessions:
        ids = []
        for x in ss["drills"]:
            did = f"stay-{x['map']}-{x['series']}-r{x['n']}"
            d = {**round_file(x["r"], x["a"], x["T"], x["look"], sorted(Regions(map_meta(x["map"])).sites), x["start"],
                              series_index, did, ss["id"]),
                 "stay": S.stay_block(x, F[x["map"]], guards)}
            name = f"drill-{did}.json"
            (out / name).write_text(json.dumps(d, separators=(",", ":")))
            keep.add(name)
            ids.append(did)
            index.append({"id": did, "kind": "stay", "session": ss["id"], "map": d["map"], "attack": d["attack"]["name"],
                          "defend": d["defend"]["name"], "round": d["source"]["round"], "date": d["source"]["date"],
                          "score": d["source"]["score"]})
        ss["drills"] = ids
        del ss["start"]
    sessions = play_order(sessions, stay_sessions)
    # what the pros did, for the end of a stay-or-leave match: every quiet site with a defender, maps with a mid
    on_mid = [x for x in guards if x["map"] in letters]
    (out / "stay.json").write_text(json.dumps({
        "groups": list(S.GROUPS),
        "pros": S.by_mid(on_mid, lambda x: x["stayed"]),
        "cloud9": S.by_mid([x for x in on_mid if x["defend"] == FOCUS_DEFENDER], lambda x: x["stayed"]),
        "rounds": len(picks), "sessions": len(stay_sessions), "maps": sorted(letters),
        "came": S.by_mid(picks, lambda x: x["site"] == x["q"]), "stayed": S.by_mid(picks, lambda x: x["stayed"]),
        "died": sum(x["stayed"] is None for x in picks),
    }, separators=(",", ":")))
    for f in out.glob("drill-*.json"):  # drills from an older build
        if f.name not in keep:
            f.unlink()
    (out / "index.json").write_text(json.dumps({"drills": index, "sessions": sessions, "method": method}, separators=(",", ":")))
    for ss in sessions[:4]:
        print(f"session {ss['id']}: {len(ss['drills'])}")
    print(f"wrote {len(F)} maps, {len(index)} drills in {len(sessions)} sessions -> {out}")

    # the scouting page: every opponent's habits, the night before each match (scout.py)
    import scout
    scout.write_all(out, rounds)
    gc = scout.write_gc(out)  # the second competition, Game Changers NA, into derived/gc/, when its data is there

    # the map as a model: heights and paths, then two pictures per map (ground.py, floor.mjs)
    import ground
    maps = sorted(F)
    ground.write_all(OUT / "cache" / "ground", rounds, maps)
    ground.draw_all(out, OUT / "cache" / "ground", maps)

    # maps only Game Changers plays (Summit): the same steps from its own rounds; the others keep their pictures
    if gc:
        gc_maps(out, *gc, have=maps)


def gc_maps(out: Path, rounds: list[Round], folder: Path, have: list[str] | None = None) -> list[str]:
    """Maps in the second competition that VCT doesn't have: their file and pictures, from that competition's rounds."""
    import ground
    have = have if have is not None else sorted(p.stem[6:] for p in out.glob("quiet-*.json"))  # VCT's maps: each has a quiet sites file
    new = sorted({r.map for r in rounds if r.map} - set(have))
    if not new:
        return new
    on = [r for r in rounds if r.map in new]
    for name in new:
        (out / f"map-{name}.json").write_text(json.dumps(build_map(name, on, main_only=True), separators=(",", ":")))
    ground.write_all(OUT / "cache" / "ground", on, new, folder)
    ground.draw_all(out, OUT / "cache" / "ground", new)
    return new


if __name__ == "__main__":
    main()
