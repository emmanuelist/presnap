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
from grid import Round, read_csv  # noqa: E402
from parse import TEAM, load_rounds  # noqa: E402
from paths import DATA, OUT  # noqa: E402

# A drill is a real round, a freeze moment and the habit it tests. The round
# was chosen because three independent signals agree on it (see README):
# the rule below, look-alike rounds from other matches, and a player tell.
DRILLS = [
    {
        "id": "g2-split-01",
        "team": TEAM,
        "map": "split",
        "series": "2775993",  # G2 v MIBR, VCT Americas Stage 1 2025 Playoffs, map 3
        "round": 19,
        # 1:20 on the round clock. Not 1:15: that falls in a 4.6 s gap between samples.
        "freeze_at": 20.0,
        "tell_player": None,
    },
    {
        "id": "g2-ascent-01",
        "team": TEAM,
        "map": "ascent",
        "series": "2775994",  # G2 v Sentinels, VCT Americas Stage 1 2025 Playoffs
        "round": 12,
        "freeze_at": 25.0,  # seconds after barrier drop: 1:15 on the round clock
        "tell_player": "valyn",
    },
]
ROUND_CLOCK = 100.0  # VALORANT action phase, seconds
# GRID positions in the first seconds after barrier drop arrive ahead of the
# clock: attackers show up past the lobbies sooner than anyone can run there.
# By ~10 s the depth matches running speed from spawn, so the tape starts here.
TAPE_START = 10.0
LOOKALIKES = 7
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
    team, T = cfg["team"], cfg["freeze_at"]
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
    assert r.freeze is not None and 25 <= r.freeze <= 35, f"drill round freeze was {r.freeze}s"
    look = attackers_at(r, team, T, reg)
    site = reg.site(r.plant["at"])

    # Evidence is computed on OTHER matches only, never the drill's own series.
    others = [x for x in pool if x.series != r.series and x.plant["t"] >= T + 8]
    looks = {id(x): attackers_at(x, team, T, reg) for x in others}
    others = [x for x in others if looks[id(x)]]

    base_pool = [x for x in pool if x.series != r.series]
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

    for p in look:
        da = min(math.hypot(p["x"] - c[2], p["y"] - c[3]) for c in reg.c if c[0] == "A")
        dmb = min(math.hypot(p["x"] - c[2], p["y"] - c[3]) for c in reg.c if c[0] in ("Mid", "B"))
        print(f"   {p['name']:8} {p['super']} {p['region']:10} nearest A {da:5.0f}  nearest Mid/B {dmb:5.0f}  ratio {da / max(dmb, 1):.1f}")
    return {
        "id": cfg["id"],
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
            "rule": {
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
        },
        "method": {
            "pool": f"{r.team_names[team]} attack rounds on {m['displayName']} with a plant, from valid games in {len({x.series for x in pool})} series",
            "excluded": "rounds with no plant; the drill's own match is left out of every count",
            "site": "the site callout nearest the plant position",
            "regions": "each player is placed at the nearest named callout",
            "positions": "GRID samples positions when events happen (about once a second, sometimes several seconds apart); dots move in straight lines between samples",
            "start": f"in the first seconds after barrier drop the feed reports positions players can't have reached yet, so the tape starts {TAPE_START:.0f} s in, once positions match running speed from spawn",
        },
    }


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


def main() -> None:
    rounds = load_rounds(TEAM)
    fix_names(rounds)
    series_index = {s["series_id"]: s for s in read_csv(DATA / "val" / "series.csv")}
    out = OUT / "derived"
    out.mkdir(parents=True, exist_ok=True)
    maps = sorted({d["map"] for d in DRILLS})
    for name in maps:
        (out / f"map-{name}.json").write_text(json.dumps(build_map(name, rounds), separators=(",", ":")))
    index = []
    for cfg in DRILLS:
        d = build_drill(cfg, rounds, series_index)
        (out / f"drill-{d['id']}.json").write_text(json.dumps(d, separators=(",", ":")))
        index.append({"id": d["id"], "map": d["map"], "attack": d["attack"]["name"], "defend": d["defend"]["name"],
                      "round": d["source"]["round"], "date": d["source"]["date"]})
        ev = d["evidence"]
        print(f"drill {d['id']}: {d['attack']['name']} v {d['defend']['name']} r{d['source']['round']} -> {d['plant']['site']}"
              f" | rule {ev['rule']['yes']} / {ev['rule']['no']} | lookalikes {Counter(x['site'] for x in ev['lookalikes'])}"
              f" | tell {ev['tell']}")
    (out / "index.json").write_text(json.dumps({"drills": index}, separators=(",", ":")))
    print(f"wrote {len(maps)} map(s), {len(index)} drill(s) -> {out}")


if __name__ == "__main__":
    main()
