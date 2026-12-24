"""Build drills and map files from local GRID data.

    STL_DATA_DIR=../stl-hackathon-2026-grid-starter python3 -I pipeline/build.py

Writes to PRESNAP_OUT_DIR (default ../presnap-derived), which is outside the
repo. The web app's dev server reads it from there; nothing lands in git.
"""
from __future__ import annotations

import base64
import re
import json
import math
import sys
import urllib.request
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grid import Round, read_csv, ts  # noqa: E402
from parse import TEAM, load_rounds  # noqa: E402
from paths import DATA, OUT  # noqa: E402

# A drill is a real round and the moment the tape stops. The drill rule
# (RULE, below) picks every drill from all of G2's attack rounds; it never
# looks at how the round ended. Only the order is chosen by hand: the first
# three sessions are matches picked for the story, then every other drill
# follows by map, in date order.
FIRST_SESSIONS = [  # (opponent, scheduled date in UTC, map), in play order
    ("MIBR", "2025-05-03", "split"),
    ("Cloud9", "2025-08-17", "ascent"),
    ("MIBR", "2025-05-03", "ascent"),
]
MAP_ORDER = ["haven", "ascent", "split", "lotus", "pearl"]
SESSION_MAX = 7
# A player tell is shown only where one was checked by hand.
TELLS = {("2775994", 12): "valyn"}
THREE_SITES = {"haven", "lotus"}  # the nobody-on-A clue is left off these for now
ROUND_CLOCK = 100.0  # VALORANT action phase, seconds
# GRID positions in the first seconds after barrier drop arrive ahead of the
# clock: attackers show up past the lobbies sooner than anyone can run there.
# By ~10 s the depth matches running speed from spawn, so the tape starts here.
TAPE_START = 10.0
LOOKALIKES = 7
# The tape stops on a moment the feed recorded, as close to STOP_TARGET after
# barrier drop as it can, where every living attacker has a real position.
STOP_TARGET, STOP_WINDOW, STOP_NEAR = 20.0, (16.0, 28.0), 0.75
# The drill rule. It never looks at how the round ended.
RULE = {"agree": 6, "earlier_rounds": 15, "earlier_matches": 3, "buy": (25, 35), "alive": 4, "plant_after": 8}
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


def chamfer(a: list[dict], b: list[dict]) -> float:
    def f(A, B):
        return sum(min(math.hypot(p["x"] - q["x"], p["y"] - q["y"]) for q in B) for p in A) / len(A)
    return f(a, b) + f(b, a)


def nobody_a_side(look: list[dict]) -> bool:
    return not any(p["super"] == "A" for p in look)


def alive_attackers(r: Round, team: str, t: float) -> list[str]:
    return [pid for pid, p in r.players.items() if p.team == team and not dead_by(r, pid, t)]


def choose_stop(r: Round, team: str) -> float:
    """The recorded moment nearest STOP_TARGET at which every living attacker
    has a real position sample within STOP_NEAR seconds."""
    lo, hi = STOP_WINDOW
    att = [pid for pid, p in r.players.items() if p.team == team]
    times = sorted({s[0] for pid in att for s in r.tracks.get(pid, []) if lo <= s[0] <= hi})

    def covered(t: float) -> bool:
        return all(any(abs(s[0] - t) <= STOP_NEAR for s in r.tracks.get(pid, []))
                   for pid in alive_attackers(r, team, t))

    ok = [t for t in times if covered(t)]
    if not ok:
        raise SystemExit(f"no recorded stop for {r.series} r{r.number} in {lo:.0f}-{hi:.0f} s")
    return min(ok, key=lambda t: abs(t - STOP_TARGET))


def earlier_series(series_index: dict, series: str) -> set[str]:
    """Matches scheduled before this one, by full start time: G2 played two
    matches on 3 May 2025, so the date alone can't tell them apart."""
    start = ts(series_index[series]["scheduled_start"])
    return {k for k, v in series_index.items() if ts(v["scheduled_start"]) < start}


# ── drill ───────────────────────────────────────────────────────────────────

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


def round_label(r: Round, series_index: dict, team: str) -> dict:
    s = series_index[r.series]
    opp = next(t for t in r.sides if t != team)
    return {"series": r.series, "round": r.number, "opponent": display_team(r.team_names.get(opp, opp)),
            "event": s["event"], "stage": s["stage"], "date": s["scheduled_start"][:10]}


def build_drill(cfg: dict, rounds: list[Round], series_index: dict) -> dict:
    team = cfg["team"]
    m = map_meta(cfg["map"])
    frame, reg = Frame(m), Regions(m)
    on_map = [r for r in rounds if r.map == cfg["map"]]
    pool = [r for r in on_map if r.sides.get(team) == "attacker" and r.plant and r.plant["at"] and r.plant["team"] == team]
    for r in pool:
        r.site = reg.site(r.plant["at"])  # type: ignore[attr-defined]

    r = next(x for x in on_map if x.series == cfg["series"] and x.number == cfg["round"])
    assert r.sides.get(team) == "attacker" and r.plant, "drill round must be an attack round with a plant"
    # A long freeze can mean the feed logged barrier drop late; drills use
    # only rounds whose buy phase has the normal length.
    T = choose_stop(r, team)
    look = attackers_at(r, team, T, reg)
    site = reg.site(r.plant["at"])

    # Evidence comes only from matches played before this one: what a coach
    # would really have had. A round counts if its plant came at least
    # RULE["plant_after"] s after the stop, so it was still open at that moment.
    before = earlier_series(series_index, r.series)
    others = [x for x in pool if x.series in before and x.plant["t"] >= T + RULE["plant_after"]]
    looks = {id(x): attackers_at(x, team, T, reg) for x in others}
    others = [x for x in others if looks[id(x)]]

    base_pool = [x for x in pool if x.series in before]
    base = Counter(x.site for x in base_pool)
    rule_yes = Counter(x.site for x in others if nobody_a_side(looks[id(x)]))
    rule_no = Counter(x.site for x in others if not nobody_a_side(looks[id(x)]))

    applies = nobody_a_side(look)
    rule_rounds = [{**round_label(x, series_index, team), "site": x.site}
                   for x in others if nobody_a_side(looks[id(x)]) == applies]

    near = sorted(others, key=lambda x: chamfer(look, looks[id(x)]))[:LOOKALIKES]
    lookalikes = [{
        **round_label(x, series_index, team),
        "site": x.site,
        "positions": [[*map(lambda v: round(v, 4), frame(p["x"], p["y"]))] for p in looks[id(x)]],
        # where that round's spike really went down (the reveal lands a marker here)
        "plant": {
            "at": [*map(lambda v: round(v, 4), frame(*x.plant["at"]))],
            "t": round(x.plant["t"], 2),
        },
        "distance": round(chamfer(look, looks[id(x)])),
    } for x in near]

    near_sites = Counter(x.site for x in near)
    agree = near_sites.most_common(1)[0][1] if near else 0
    checks = {
        "agree": agree >= RULE["agree"],
        "earlierRounds": len(others) >= RULE["earlier_rounds"] and len({x.series for x in others}) >= RULE["earlier_matches"],
        "buy": r.freeze is not None and RULE["buy"][0] <= r.freeze <= RULE["buy"][1],
        "alive": len(look) >= RULE["alive"],
        "plantAfter": r.plant["t"] >= T + RULE["plant_after"],
    }
    if not all(checks.values()):
        raise SystemExit(f"{cfg['id']} fails the drill rule: {checks}")
    selection = {"passes": True, "checks": checks, "agree": agree, "of": len(near), "rule": RULE,
                 "earlierMatches": len({x.series for x in others}),
                 "byMatch": dict(Counter(x.series for x in near))}

    tell_name = cfg.get("tell_player")
    tell_now = next((p for p in look if p["name"] == tell_name), None)
    tell = None
    if tell_name and tell_now:
        c = Counter()
        for x in others:
            q = next((p for p in looks[id(x)] if p["name"] == tell_name), None)
            if q and q["region"] == tell_now["region"] and q["super"] == tell_now["super"]:
                c[x.site] += 1
        tell = {"player": tell_name, "where": f'{tell_now["super"]} {tell_now["region"]}', "counts": dict(c)}

    def pt(xy):
        return [round(v, 4) for v in frame(*xy)] if xy else None

    players = []
    for pid, p in r.players.items():
        players.append({"id": pid, "name": p.name, "agent": p.agent, "team": p.team,
                        "side": "attack" if r.sides.get(p.team) == "attacker" else "defend"})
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
        return [[round(t, 2), *pt((x, y))] for t, x, y in head + after]

    tracks = {pid: trim(tr) for pid, tr in r.tracks.items()}
    opp = next(t for t in r.sides if t != team)
    series_games = [g for g in read_csv(DATA / "meta" / "games.csv") if g["series_id"] == r.series and g["session_valid"] == "True"]
    game_no = next((int(g["game_number"]) for g in series_games if g["game_id"] == r.game), None)

    return {
        "id": cfg["id"],
        "session": cfg.get("session"),
        "map": cfg["map"],
        "mapName": m["displayName"],
        "attack": {"id": team, "name": display_team(r.team_names[team])},
        "defend": {"id": opp, "name": display_team(r.team_names[opp])},
        "source": {**round_label(r, series_index, team), "game": game_no,
                   "score": {"attack": r.score_before.get(team, 0), "defend": r.score_before.get(opp, 0)},
                   "loadout": {"attack": r.loadout.get(team, 0), "defend": r.loadout.get(opp, 0)}},
        "tapeStart": TAPE_START,
        "freezeAt": T,
        "roundClock": ROUND_CLOCK,
        "end": end,
        "players": players,
        "tracks": tracks,
        "kills": [{"t": k["t"], "killer": k["killer"], "victim": k["victim"], "weapon": k["weapon"], "at": pt(k["at"])}
                  for k in r.kills if "victim" in k],
        "abilities": [{"t": a["t"], "player": a["player"], "ability": a["ability"], "at": pt(a["at"])}
                      for a in r.abilities if a["at"] and TAPE_START <= a["t"] <= end],
        "plant": {"t": r.plant["t"], "player": r.plant["player"], "site": site, "at": pt(r.plant["at"])},
        "outcome": outcome(r, team),
        "lookAtFreeze": [{"name": p["name"], "where": f'{p["super"]} {p["region"]}'} for p in look],
        "evidence": {
            "baseRate": {"counts": dict(base), "rounds": len(base_pool), "series": len({x.series for x in base_pool})},
            # left off three-site maps for now: a better version of this clue is coming
            "rule": None if cfg["map"] in THREE_SITES else {
                "id": "nobody-a-side",
                "applies": applies,
                "matches": rule_rounds,  # every round counted on the side that applies
                "yes": dict(rule_yes),
                "no": dict(rule_no),
                "rounds": len(others),
                "series": len({x.series for x in others}),
            },
            "lookalikes": lookalikes,
            "tell": tell,
            "earlier": sorted(before & {x.series for x in pool}, key=lambda k: series_index[k]["scheduled_start"]),
        },
        "selection": selection,
        "method": {
            "pool": f"{r.team_names[team]} attack rounds on {m['displayName']} with a plant, from valid games in {len({x.series for x in pool})} series",
            "excluded": "rounds with no plant; only matches scheduled before this one count, and only rounds whose plant came at least 8 s after the stop",
            "stop": f"the recorded moment nearest {STOP_TARGET:.0f} s after barrier drop ({STOP_WINDOW[0]:.0f}-{STOP_WINDOW[1]:.0f} s) at which every living attacker has a real position within {STOP_NEAR} s",
            "site": "the site callout nearest the plant position",
            "regions": "each player is placed at the nearest named callout",
            "positions": "GRID samples positions when events happen (about once a second, sometimes several seconds apart); dots move in straight lines between samples",
            "start": f"in the first seconds after barrier drop the feed reports positions players can't have reached yet, so the tape starts {TAPE_START:.0f} s in, once positions match running speed from spawn",
        },
    }


def favourite_score(counts: Counter, site: str) -> float:
    """Always guessing the site they had planted most: 1 if it is the real
    site, 0 if not, and 1/k when k sites tie for most and the real site is
    one of them (a fair coin among the tied sites)."""
    if not counts:
        return 0.0
    top = max(counts.values())
    tied = [s for s, n in counts.items() if n == top]
    return 1 / len(tied) if site in tied else 0.0


def backtest(rounds: list[Round], series_index: dict, team: str) -> dict:
    """The method on every testable attack round, not only the drills: for each
    round, the 7 most similar rounds from earlier matches name a site. A round
    is testable when it has at least RULE["earlier_rounds"] earlier rounds from
    RULE["earlier_matches"] matches and its plant came RULE["plant_after"] s or
    more after its stop. Nothing here looks at the result except the score."""
    start = {k: ts(v["scheduled_start"]) for k, v in series_index.items()}
    rows = []
    for name in sorted({r.map for r in rounds if r.map}):
        try:
            m = map_meta(name)
        except StopIteration:  # a map the callout API doesn't know
            continue
        reg = Regions(m)
        pool = [r for r in rounds if r.map == name and r.sides.get(team) == "attacker" and r.plant and r.plant["at"] and r.plant["team"] == team]
        for r in pool:
            r.site = reg.site(r.plant["at"])  # type: ignore[attr-defined]
        for r in pool:
            try:
                T = choose_stop(r, team)
            except SystemExit:
                continue
            look = attackers_at(r, team, T, reg)
            if not look or r.plant["t"] < T + RULE["plant_after"]:
                continue
            others = [x for x in pool if start[x.series] < start[r.series] and x.plant["t"] >= T + RULE["plant_after"]]
            looks = {id(x): attackers_at(x, team, T, reg) for x in others}
            others = [x for x in others if looks[id(x)]]
            if len(others) < RULE["earlier_rounds"] or len({x.series for x in others}) < RULE["earlier_matches"]:
                continue
            near = sorted(others, key=lambda x: chamfer(look, looks[id(x)]))[:LOOKALIKES]
            site, agree = Counter(x.site for x in near).most_common(1)[0]
            drill = (agree >= RULE["agree"] and r.freeze is not None and RULE["buy"][0] <= r.freeze <= RULE["buy"][1]
                     and len(look) >= RULE["alive"])
            oc = Counter(x.site for x in others)
            ties = sum(1 for n in oc.values() if n == max(oc.values())) > 1
            opp = next(t for t in r.sides if t != team)
            rows.append({"series": r.series, "map": name, "round": r.number, "right": site == r.site, "agree": agree,
                         "drill": drill, "fav": favourite_score(oc, r.site), "tie": ties, "site": r.site,
                         "start": series_index[r.series]["scheduled_start"],
                         "opponent": display_team(r.team_names.get(opp, opp))})

    def score(rs):
        return {"right": sum(x["right"] for x in rs), "of": len(rs), "matches": len({x["series"] for x in rs}),
                # always guessing the site with the most earlier plants, ties split evenly
                "favourite": sum(x["fav"] for x in rs), "ties": sum(x["tie"] for x in rs)}
    return rows, {
        "testable": score(rows),
        "sure": {**score([x for x in rows if x["agree"] >= RULE["agree"]]), "agree": RULE["agree"]},
        "unsure": score([x for x in rows if x["agree"] < RULE["agree"]]),
        "drills": score([x for x in rows if x["drill"]]),
        "rule": RULE,
    }


def make_sessions(drills: list[dict]) -> list[dict]:
    """Group the rule's drills into sessions, in play order. `drills` carry
    series, map, round, start (scheduled start, ISO) and opponent. The first
    sessions are whole matches on one map, picked by hand; the rest go by map
    in MAP_ORDER, in date order, split into near-equal sessions of at most
    SESSION_MAX rounds."""
    def key(d):
        return (d["start"], d["round"])

    left = sorted(drills, key=key)
    out = []
    for opp, date, name in FIRST_SESSIONS:
        mine = [d for d in left if d["opponent"] == opp and d["start"][:10] == date and d["map"] == name]
        if not mine:
            raise SystemExit(f"no drills for the session G2 v {opp}, {name}, {date}")
        left = [d for d in left if d not in mine]
        out.append({"id": f"g2-{opp.lower().replace(' ', '')}-{name}-{date}", "kind": "match", "map": name,
                    "opponent": opp, "date": date, "drills": mine})
    for name in MAP_ORDER + sorted({d["map"] for d in left} - set(MAP_ORDER)):
        mine = [d for d in left if d["map"] == name]
        if not mine:
            continue
        k = math.ceil(len(mine) / SESSION_MAX)
        sizes = [len(mine) // k + (1 if i < len(mine) % k else 0) for i in range(k)]
        at = 0
        for i, n in enumerate(sizes):
            out.append({"id": f"{name}-{i + 1}", "kind": "map", "map": name, "part": i + 1, "parts": k,
                        "drills": mine[at:at + n]})
            at += n
    return out


def build_map(name: str, rounds: list[Round]) -> dict:
    m = map_meta(name)
    frame = Frame(m)
    on_map = [r for r in rounds if r.map == name]
    hits, samples = walkable_grid(on_map, frame)
    fine, _ = walkable_grid(on_map, frame, FINE_CELLS)
    sites, callouts = [], []
    for c in m["callouts"]:
        u, v = frame(c["location"]["x"], c["location"]["y"])
        item = {"super": c["superRegionName"], "region": c["regionName"], "at": [round(u, 4), round(v, 4)]}
        (sites if c["regionName"] == "Site" else callouts).append(item)
    return {
        "map": name,
        "name": m["displayName"],
        "grid": {"n": GRID_CELLS, "data": encode_grid(hits, GRID_CELLS)},
        "fine": {"n": FINE_CELLS, "data": encode_grid(fine, FINE_CELLS)},
        "sites": sites,
        "callouts": callouts,
        "provenance": {"samples": samples, "rounds": len(on_map), "series": len({r.series for r in on_map}),
                       "callouts": "valorant-api.com (community API built from game files)"},
    }


def drill_id(d: dict) -> str:
    return f"{d['map']}-{d['series']}-r{d['round']}"


def main() -> None:
    rounds = load_rounds(TEAM)
    fix_names(rounds)
    series_index = {s["series_id"]: s for s in read_csv(DATA / "val" / "series.csv")}
    out = OUT / "derived"
    out.mkdir(parents=True, exist_ok=True)

    rows, method = backtest(rounds, series_index, TEAM)
    print(f"backtest: testable {method['testable']}\n  6-7 agree {method['sure']}\n  <=5 {method['unsure']}\n  drills {method['drills']}")
    sessions = make_sessions([x for x in rows if x["drill"]])

    maps = sorted({d["map"] for ss in sessions for d in ss["drills"]})
    for name in maps:
        (out / f"map-{name}.json").write_text(json.dumps(build_map(name, rounds), separators=(",", ":")))

    index, keep = [], set()
    for ss in sessions:
        ids = []
        for row in ss["drills"]:
            cfg = {"id": drill_id(row), "team": TEAM, "map": row["map"], "series": row["series"], "round": row["round"],
                   "session": ss["id"], "tell_player": TELLS.get((row["series"], row["round"]))}
            d = build_drill(cfg, rounds, series_index)
            # the drill and the backtest must agree on the same round
            near = Counter(x["site"] for x in d["evidence"]["lookalikes"]).most_common(1)[0][0]
            assert (near == d["plant"]["site"]) == row["right"], f"{cfg['id']}: drill and backtest disagree"
            name = f"drill-{d['id']}.json"
            (out / name).write_text(json.dumps(d, separators=(",", ":")))
            keep.add(name)
            ids.append(d["id"])
            index.append({"id": d["id"], "session": ss["id"], "map": d["map"], "attack": d["attack"]["name"],
                          "defend": d["defend"]["name"], "round": d["source"]["round"], "date": d["source"]["date"],
                          "score": d["source"]["score"]})
            print(f"  {d['id']:22} v {d['defend']['name']:14} {d['source']['date']}  {d['source']['score']['attack']}-{d['source']['score']['defend']}"
                  f"  stop {d['freezeAt']:5.2f}  similar {dict(Counter(x['site'] for x in d['evidence']['lookalikes']).most_common())}"
                  f"  planted {d['plant']['site']}")
        ss["drills"] = ids
        print(f"session {ss['id']}: {len(ids)}")
    for f in out.glob("drill-*.json"):  # drills from an older build
        if f.name not in keep:
            f.unlink()
    (out / "index.json").write_text(json.dumps({"drills": index, "sessions": sessions, "method": method}, separators=(",", ":")))
    print(f"wrote {len(maps)} map(s), {len(index)} drill(s) in {len(sessions)} sessions -> {out}")


if __name__ == "__main__":
    main()
