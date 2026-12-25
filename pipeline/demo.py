"""The online demo's data: a small part of the derived folder, for a static host.

    python3 -I pipeline/demo.py        (npm run demo:data)

Reads PRESNAP_OUT_DIR/derived and writes PRESNAP_OUT_DIR/demo, both outside
the repo. What goes in (internal/JOB-5.md):

- the opening match (G2 v MIBR on Split, call the site, 5 rounds)
- every round Cloud9 defended: 64 call the site, 111 stay or leave
- Opponents: the 28 nights before a Cloud9 match, and Cloud9's own 26
- quiet sites for all 11 maps, the counts as built and the dots stripped
- "Players repeat. Plans don't." whole, and the map files and pictures

Season totals (874, 1,687, 340 nights, the method's counts) stay the full
totals: they describe the method, not what the demo holds. The quiet dots
lose their match and date, and positions are rounded to half a metre, so no
match can be rebuilt from them; the counts beside them were computed from
the full rows before this runs. The end of a match, which counted earlier
quiet rounds by date, gets those rounds precomputed per session instead.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paths import OUT  # noqa: E402

SRC = OUT / "derived"
DEMO = OUT / "demo"
FOCUS = "Cloud9"
FOCUS_GC = "Cloud9 GC"  # Game Changers: only the pages with Cloud9's Game Changers team
OPENER = "g2-esports-v-mibr-split-2025-05-03"
HALF_METRE = 50  # game units
END_CLOCK = "1:20"  # the end of a match counts quiet rounds at 1:20 (src/end/EndScreen.tsx)
MAPS = ("abyss", "ascent", "bind", "corrode", "fracture", "haven", "icebox", "lotus", "pearl", "split", "sunset")


def read(name: str):
    return json.loads((SRC / name).read_text())


def write(name: str, value) -> None:
    path = DEMO / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, separators=(",", ":"), ensure_ascii=False))


def copy(name: str) -> None:
    path = DEMO / name
    path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(SRC / name, path)


def snap(v: float, step: float) -> float:
    return round(round(v / step) * step, 4)


def pick_drills(ix: dict) -> tuple[set[str], list[dict]]:
    opener = next(s for s in ix["sessions"] if s["id"] == OPENER)
    keep = {d["id"] for d in ix["drills"] if d["defend"] == FOCUS} | set(opener["drills"])
    sessions = [s for s in ix["sessions"] if s["drills"] and all(x in keep for x in s["drills"])]
    held = {x for s in sessions for x in s["drills"]}
    if held != keep:
        raise SystemExit(f"demo: {len(keep - held)} rounds are in no whole session")
    return keep, sessions


def pick_pages(scout: dict, folder: str = "", focus: str = FOCUS) -> list[str]:
    """Nights before a match with the focus team, and its own nights. Never all-footage pages."""
    keys = []
    for f in sorted((SRC / folder / "scout").glob("*.json")):
        if f.stem.endswith(".all"):
            continue
        p = json.loads(f.read_text())
        if p["opponent"] == focus or p["team"]["name"] == focus:
            keys.append(f.stem)
    return keys


def scout_index(scout: dict, keys: list[str]) -> dict:
    have = {tuple(k.split(".")) for k in keys}
    teams = []
    for t in scout["teams"]:
        maps = {m: [n for n in nights if (t["slug"], m, n["series"]) in have] for m, nights in t["maps"].items()}
        maps = {m: v for m, v in maps.items() if v}
        if maps:
            teams.append({**t, "maps": maps})
    # the season's totals (pages, honesty) are the full ones: they describe the method
    return {**scout, "teams": teams, "demo": {"pages": len(keys), "all": False}}


def quiet_rows(name: str, per_unit: float) -> tuple[dict, dict]:
    """The stripped rows for the page, and the full 1:20 rows for the end-of-match files."""
    full = read(name)
    step = HALF_METRE * per_unit
    out = {"map": full["map"], "clocks": {}}
    for clock, rows in full["clocks"].items():
        out["clocks"][clock] = [
            {"site": r["site"], "c": r["c"], "plant": [snap(v, step) for v in r["plant"]], "P": [[snap(v, step) for v in p] for p in r["P"]]}
            for r in rows]
    return out, full


def end_rounds(session: dict, rows: list[dict], sites: list[str], start: str, step: float) -> dict:
    """For each site: every earlier round (any team) with that site quiet at 1:20, as [site, x, y]."""
    return {q: [[r["site"], snap(r["plant"][0], step), snap(r["plant"][1], step)] for r in rows if r["w"] < start and not r["c"].get(q)]
            for q in sites}


def main() -> None:
    if not (SRC / "index.json").exists():
        raise SystemExit(f"demo: no derived data at {SRC}; run npm run data first")
    if DEMO.exists():
        shutil.rmtree(DEMO)
    DEMO.mkdir(parents=True)

    ix = read("index.json")
    keep, sessions = pick_drills(ix)
    drills = [d for d in ix["drills"] if d["id"] in keep]
    for d in drills:
        copy(f"drill-{d['id']}.json")
    full = {"drills": len(ix["drills"]), "call": sum(d["kind"] == "call" for d in ix["drills"]),
            "stay": sum(d["kind"] == "stay" for d in ix["drills"]), "sessions": len(ix["sessions"])}
    focus = sum(d["defend"] == FOCUS for d in drills)
    write("index.json", {**ix, "drills": drills, "sessions": sessions,
                         "demo": {"full": full, "focus": focus, "opener": OPENER, "focusName": FOCUS}})

    # maps: all 11, as quiet sites shows every map
    per_unit = {}
    for m in MAPS:
        copy(f"map-{m}.json")
        per_unit[m] = read(f"map-{m}.json")["ground"]["perUnit"]
        for view in ("flat", "tilt"):
            copy(f"floor-{m}-{view}.jpg")
            copy(f"floor-{m}-{view}.png")

    # quiet sites: counts as built, rows stripped; the end of a match gets its earlier rounds per session
    copy("quiet.json")
    full_rows = {}
    for m in MAPS:
        stripped, rows = quiet_rows(f"quiet-{m}.json", per_unit[m])
        write(f"quiet-{m}.json", stripped)
        full_rows[m] = rows["clocks"].get(END_CLOCK, [])
    for s in sessions:
        if s["kind"] != "match":
            continue
        first = read(f"drill-{s['drills'][0]}.json")
        start = first["source"].get("start") or f"{first['source']['date']}T00:00:00Z"
        sites = sorted({x["super"] for x in read(f"map-{s['map']}.json")["sites"]})
        write(f"end-{s['id']}.json", end_rounds(s, full_rows[s["map"]], sites, start, HALF_METRE * per_unit[s["map"]]))

    # Opponents and the chart
    scout = read("scout.json")
    keys = pick_pages(scout)
    for k in keys:
        copy(f"scout/{k}.json")
    write("scout.json", scout_index(scout, keys))
    copy("repeats.json")
    copy("stay.json")

    # Game Changers: the pages with Cloud9 GC (its nights and the nights before facing it), their index, the
    # second test's numbers, and the maps only Game Changers plays that those pages are on (Summit)
    gc_keys = []
    if (SRC / "gc" / "scout.json").exists():
        gsc = read("gc/scout.json")
        gc_keys = pick_pages(gsc, "gc", FOCUS_GC)
        for k in gc_keys:
            copy(f"gc/scout/{k}.json")
        write("gc/scout.json", scout_index(gsc, gc_keys))
        copy("gc/repeats.json")
        for m in sorted({k.split(".")[1] for k in gc_keys} - set(MAPS)):
            copy(f"map-{m}.json")
            for view in ("flat", "tilt"):
                copy(f"floor-{m}-{view}.jpg")
                copy(f"floor-{m}-{view}.png")
    # the preview picture for a shared link (the freeze on Split, 1200x630), made once from the running app
    if (OUT / "og.png").exists():
        shutil.copyfile(OUT / "og.png", DEMO / "og.png")

    size = sum(f.stat().st_size for f in DEMO.rglob("*") if f.is_file())
    n = sum(1 for f in DEMO.rglob("*") if f.is_file())
    print(f"  demo      {len(drills)} rounds ({focus} {FOCUS} defended), {len(sessions)} sessions, {len(keys)} + {len(gc_keys)} Opponents pages, "
          f"{n} files, {size / 1e6:.1f} MB -> {DEMO}")


if __name__ == "__main__":
    main()
