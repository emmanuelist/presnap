"""Parse the local GRID series into rounds, cached outside the repo."""
from __future__ import annotations

import pickle
import sys
import time
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grid import parse_series, read_csv  # noqa: E402
from paths import DATA, OUT  # noqa: E402

TEAM = "96"  # G2 Esports (VALORANT), meta/teams.csv


def valid_games() -> set[str]:
    return {g["game_id"] for g in read_csv(DATA / "meta" / "games.csv")
            if g["title"] == "val" and g["session_valid"] == "True"}


def series_for_team(team_id: str) -> list[dict]:
    games = read_csv(DATA / "meta" / "games.csv")
    ids = {g["series_id"] for g in games if g["title"] == "val" and team_id in (g["team1_id"], g["team2_id"])}
    index = {s["series_id"]: s for s in read_csv(DATA / "val" / "series.csv")}
    out = []
    for sid in sorted(ids):
        path = DATA / index[sid]["file"]
        if path.exists():
            out.append(index[sid])
    return out


def _one(args):
    sid, path, vg = args
    return parse_series(Path(path), sid, vg)


def load_rounds(team_id: str = TEAM, refresh: bool = False):
    cache = OUT / "cache" / f"rounds-{team_id}.pkl"
    if cache.exists() and not refresh:
        return pickle.loads(cache.read_bytes())
    t = time.time()
    vg = valid_games()
    series = series_for_team(team_id)
    with Pool(6) as p:
        parts = p.map(_one, [(s["series_id"], str(DATA / s["file"]), vg) for s in series], chunksize=1)
    rounds = [r for part in parts for r in part]
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(pickle.dumps(rounds))
    print(f"parsed {len(series)} series, {len(rounds)} rounds in {time.time() - t:.0f}s -> {cache}")
    return rounds


TOP_EVENTS = ("VCT", "VALORANT Masters")  # VCT Americas 2025 and Masters Toronto: 130 matches provided, 129 with usable rounds


def top_series() -> list[dict]:
    """Every top-level match, in series.csv order (the order the evidence is read in)."""
    out = []
    for s in read_csv(DATA / "val" / "series.csv"):
        if s["event"].startswith(TOP_EVENTS):
            if not (DATA / s["file"]).exists():
                raise SystemExit(f"missing feed for series {s['series_id']}: {s['file']}")
            out.append(s)
    return out


def load_top_rounds(refresh: bool = False):
    """Every round of every top-level match. About 90 s with four processes; cached."""
    cache = OUT / "cache" / "rounds-top.pkl"
    if cache.exists() and not refresh:
        return pickle.loads(cache.read_bytes())
    t = time.time()
    vg = valid_games()
    series = top_series()
    with Pool(4) as p:
        parts = p.map(_one, [(s["series_id"], str(DATA / s["file"]), vg) for s in series], chunksize=2)
    rounds = [r for part in parts for r in part]
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(pickle.dumps(rounds))
    print(f"parsed {len(series)} series, {len(rounds)} rounds in {time.time() - t:.0f}s -> {cache}")
    return rounds


if __name__ == "__main__":
    load_top_rounds(refresh=True)
