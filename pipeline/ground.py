"""The ground under each map, from real data only (internal brief JOB-4B).

Two inputs per map, written to the cache for pipeline/floor.mjs, which draws the picture:
- paths: every recorded player position from 8 s into the round, as (u, v, joined), where joined
  says the step from the previous sample was at most 1.6 s and short enough to run;
- heights: where players stood when they used an ability, from val-ability-supplements, which
  record x, y and z. Samples moving up or down (vertical speed over 5) and broken ones (z under
  -500) are left out.

Height is where players stood, so it is "the ground", never the map's geometry: where one floor
runs above another, the picture can show only one level.
"""

from __future__ import annotations

import array
import json
import sys
from collections import defaultdict
from compression import zstd
from multiprocessing import Pool
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))

import build  # noqa: E402

FROM_S = 8.0       # paths start 8 s into the round: the buy-phase crowd at spawn is not a path
JOIN_S = 1.6       # two samples at most this far apart are one path
RUN = 850          # units a second, a little over running speed
RUN_SLACK = 60
MOVING_Z = 5       # vertical speed over this: jumping or falling, not standing
BROKEN_Z = -500


def paths(rounds, frame) -> tuple[array.array, int, int]:
    """(u, v, joined) per sample as unsigned 16-bit, with the sample and join counts."""
    out = array.array("H")
    n = joined = 0
    for r in rounds:
        for tr in r.tracks.values():
            prev = None
            for dt, x, y in tr:
                if dt < FROM_S:
                    continue
                u, v = frame(x, y)
                if not (0 <= u < 1 and 0 <= v < 1):
                    prev = None
                    continue
                link = 0
                if prev and dt - prev[0] <= JOIN_S:
                    d = ((x - prev[1]) ** 2 + (y - prev[2]) ** 2) ** 0.5
                    if d <= RUN * (dt - prev[0]) + RUN_SLACK:
                        link = 1
                        joined += 1
                out.extend((int(u * 65535), int(v * 65535), link))
                n += 1
                prev = (dt, x, y)
    return out, n, joined


def _heights(args) -> list[tuple[str, float, float, float]]:
    path, games = args
    out = []
    with zstd.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            o = json.loads(line)
            m = games.get(o.get("game_id"))
            if not m:
                continue
            for k in ("frame_before", "frame_after"):
                fr = o.get(k)
                if not fr or not fr.get("position"):
                    continue
                if abs((fr.get("velocity") or {}).get("z") or 0) > MOVING_Z:
                    continue
                p = fr["position"]
                if p.get("z") is None or p["z"] < BROKEN_Z:
                    continue
                out.append((m, p["x"], p["y"], p["z"]))
    return out


def heights(rounds, folder: Path | None = None) -> dict[str, list[tuple[float, float, float]]]:
    """Game-unit (x, y, z) per map, every match given (the supplements in folder: VCT's, or Game Changers')."""
    games = {r.game: r.map for r in rounds}
    series = sorted({r.series for r in rounds})
    files = [((folder or build.DATA) / "val-ability-supplements" / f"{s}.jsonl.zst", games) for s in series]
    files = [a for a in files if a[0].exists()]
    by: dict[str, list] = defaultdict(list)
    with Pool(6) as pool:
        for part in pool.imap_unordered(_heights, files, chunksize=2):
            for m, x, y, z in part:
                by[m].append((x, y, z))
    return by


def write_all(cache: Path, rounds, maps, folder: Path | None = None) -> dict:
    """Write <map>.paths, <map>.heights and ground.json (the scale per map) into cache; return the summary.
    ground.json keeps the maps it already has, so a second competition's maps add to it."""
    cache.mkdir(parents=True, exist_ok=True)
    by = heights(rounds, folder)
    old = cache / "ground.json"
    info = json.loads(old.read_text()) if old.exists() else {}
    for name in maps:
        m = build.map_meta(name)
        frame = build.Frame(m)
        on = [r for r in rounds if r.map == name]
        p, n, joined = paths(on, frame)
        (cache / f"{name}.paths").write_bytes(p.tobytes())
        h = array.array("f")
        kept = 0
        for x, y, z in by.get(name, []):
            u, v = frame(x, y)
            if 0 <= u < 1 and 0 <= v < 1:
                h.extend((u, v, z))
                kept += 1
        (cache / f"{name}.heights").write_bytes(h.tobytes())
        # 10 m is 1000 game units; the minimap transform's multiplier is the same on both axes
        per_unit = abs(m["xMultiplier"])
        info[name] = {"samples": n, "joined": joined, "heights": kept, "perUnit": per_unit}
    (cache / "ground.json").write_text(json.dumps(info, indent=1))
    return info


def draw_all(derived: Path, cache: Path, maps, jobs: int = 4) -> None:
    """Draw every map's pictures with pipeline/floor.mjs (Node, no packages), a few at a time."""
    import shutil
    import subprocess
    from concurrent.futures import ThreadPoolExecutor
    node = shutil.which("node")
    if not node:
        raise SystemExit("node is needed to draw the map pictures (pipeline/floor.mjs)")
    script = Path(__file__).with_name("floor.mjs")

    def one(name):
        r = subprocess.run([node, str(script), str(derived), str(cache), name], capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(f"floor.mjs {name}: {r.stderr[-800:]}")
        return r.stdout.rstrip()

    with ThreadPoolExecutor(jobs) as pool:
        for line in pool.map(one, maps):
            print(line)
