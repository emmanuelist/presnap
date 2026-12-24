"""Stream GRID VALORANT series feeds into per-round records.

Reads only from STL_DATA_DIR (outside this repo). Nothing here writes data
into the project folder: see paths.py.
"""
from __future__ import annotations

import csv
import json
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from compression import zstd  # Python 3.14+


def ts(s: str) -> float:
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


@dataclass
class Player:
    id: str
    name: str
    team: str
    agent: str | None


@dataclass
class Round:
    series: str
    game: str
    map: str
    number: int
    t0: float  # wall time when freeze time ended (barrier drop)
    sides: dict[str, str]  # team id -> attacker/defender
    team_names: dict[str, str]
    score_before: dict[str, int]
    loadout: dict[str, int]  # team loadout value at barrier drop
    players: dict[str, Player] = field(default_factory=dict)
    # pid -> [(dt, x, y)], dt seconds since barrier drop, only changed samples
    tracks: dict[str, list[tuple[float, float, float]]] = field(default_factory=dict)
    kills: list[dict] = field(default_factory=list)
    abilities: list[dict] = field(default_factory=list)
    plant: dict | None = None
    defuse: float | None = None
    explode: float | None = None
    winner: str | None = None
    end: float | None = None  # dt when the round ended
    freeze: float | None = None  # how long the freeze (buy) phase lasted in the feed, seconds

    def team_of(self, side: str) -> str | None:
        return next((t for t, s in self.sides.items() if s == side), None)


def _pos(obj: dict | None) -> tuple[float, float] | None:
    if not obj:
        return None
    p = obj.get("position")
    return (p["x"], p["y"]) if p else None


def parse_series(path: Path, series_id: str, valid_games: set[str] | None = None) -> list[Round]:
    rounds: list[Round] = []
    rolled: set[str] = set()
    bounds: dict[str, dict] = {}
    cur: Round | None = None
    side: dict[str, str] = {}
    names: dict[str, str] = {}
    pteam: dict[str, str] = {}
    pname: dict[str, str] = {}
    pagent: dict[str, str] = {}
    freeze_start: float | None = None

    def record(pid: str, xy: tuple[float, float] | None, t: float) -> None:
        if cur is None or xy is None or cur.end is not None:
            return
        dt = round(t - cur.t0, 3)
        if dt < 0:
            return
        tr = cur.tracks.setdefault(pid, [])
        if tr and (tr[-1][1], tr[-1][2]) == xy:
            return
        if tr and dt <= tr[-1][0]:
            tr[-1] = (tr[-1][0], xy[0], xy[1])
            return
        tr.append((dt, round(xy[0], 1), round(xy[1], 1)))

    with zstd.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            env = json.loads(line)
            t = ts(env["occurredAt"])
            for ev in env["events"]:
                ty = ev["type"]
                if ty == "series-!started-game":
                    rolled.add(ev["target"]["id"])
                st = ev.get("seriesState") or {}
                gs = st.get("games") or []
                g = gs[-1] if gs else None
                if g:
                    if g.get("map") and g["map"].get("bounds"):
                        bounds[g["map"]["name"]] = g["map"]["bounds"]
                    for tm in g.get("teams") or []:
                        if tm.get("side"):
                            side[tm["id"]] = tm["side"]
                        if tm.get("name"):
                            names[tm["id"]] = tm["name"]
                        for p in tm.get("players") or []:
                            pteam[p["id"]] = tm["id"]
                            if p.get("name"):
                                pname[p["id"]] = p["name"]
                            if p.get("character"):
                                pagent[p["id"]] = p["character"].get("name") or p["character"].get("id")

                if ty == "round-started-freezetime":
                    freeze_start = t
                if ty == "round-ended-freezetime" and g:
                    n = int(ev["actor"]["id"].split("-")[-1])
                    cur = Round(
                        series=series_id,
                        game=g["id"],
                        map=(g.get("map") or {}).get("name"),
                        number=n,
                        t0=t,
                        sides=dict(side),
                        team_names=dict(names),
                        score_before={tm["id"]: tm.get("score", 0) for tm in g.get("teams") or []},
                        loadout={tm["id"]: tm.get("loadoutValue") or 0 for tm in g.get("teams") or []},
                    )
                    cur.freeze = round(t - freeze_start, 2) if freeze_start is not None else None
                    for pid, tid in pteam.items():
                        cur.players[pid] = Player(pid, pname.get(pid, pid), tid, pagent.get(pid))
                    rounds.append(cur)
                    # The full snapshot sent at barrier drop carries positions
                    # players can't have reached yet (see TAPE_START in build.py).
                    continue

                # positions carried by this event's state
                if g:
                    for tm in g.get("teams") or []:
                        for p in tm.get("players") or []:
                            record(p["id"], _pos(p), t)
                for role in ("actor", "target"):
                    o = ev.get(role) or {}
                    if o.get("type") == "player":
                        record(o["id"], _pos(((o.get("state") or {}).get("game"))), t)

                if cur is None or cur.end is not None:
                    continue
                dt = round(t - cur.t0, 3)
                if ty in ("player-killed-player", "player-teamkilled-player", "player-selfkilled-player"):
                    a, v = ev["actor"], ev["target"]
                    delta = ((a.get("stateDelta") or {}).get("round") or {}).get("weaponKills") or {}
                    cur.kills.append({
                        "t": dt,
                        "killer": a["id"],
                        "victim": v["id"],
                        "weapon": next(iter(delta), None),
                        "at": _pos((v.get("state") or {}).get("game")),
                    })
                elif ty == "player-revived-player":
                    cur.kills.append({"t": dt, "revived": ev["target"]["id"]})
                elif ty == "player-used-ability":
                    a = ev["actor"]
                    cur.abilities.append({
                        "t": dt,
                        "player": a["id"],
                        "ability": ev["target"]["id"],
                        "at": _pos((a.get("state") or {}).get("game")),
                    })
                elif ty == "player-completed-plantBomb" and cur.plant is None:
                    a = ev["actor"]
                    cur.plant = {
                        "t": dt,
                        "player": a["id"],
                        "team": (a.get("state") or {}).get("teamId") or pteam.get(a["id"]),
                        "at": _pos((a.get("state") or {}).get("game")),
                    }
                elif ty == "player-completed-defuseBomb":
                    cur.defuse = dt
                elif ty == "player-completed-explodeBomb":
                    cur.explode = dt
                elif ty == "team-won-round":
                    cur.winner = ev["actor"]["id"]
                elif ty == "game-ended-round":
                    cur.end = dt

    keep = [r for r in rounds if r.game not in rolled and (valid_games is None or r.game in valid_games)]
    for r in keep:
        r.bounds = bounds.get(r.map)  # type: ignore[attr-defined]
    return keep


def read_csv(path: Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))
