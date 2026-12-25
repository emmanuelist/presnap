"""The online demo's folder (pipeline/demo.py): nothing outside its list, every link inside it opens a
file, the quiet dots stripped, and the season totals left whole. Skipped when the folder isn't built."""
import json
import re
import unittest

from pathlib import Path

from paths import OUT

DEMO = OUT / "demo"
SRC = OUT / "derived"
ALLOWED = [
    r"og\.png", r"index\.json", r"scout\.json", r"stay\.json", r"repeats\.json", r"quiet\.json",
    r"quiet-[a-z]+\.json", r"map-[a-z]+\.json", r"floor-[a-z]+-(flat|tilt)\.(jpg|png)",
    r"drill-(stay-)?[a-z]+-\d+-r\d+\.json", r"end-[a-z0-9-]+\.json", r"scout/[a-z0-9-]+\.[a-z]+\.\d+\.json",
    r"gc/scout\.json", r"gc/repeats\.json", r"gc/scout/[a-z0-9-]+\.[a-z]+\.\d+\.json",
]
GC_PAGES = sorted(json.loads((Path(__file__).parent / "gc_expected.json").read_text())["cloud9GcNights"])


def load(name):
    return json.loads((DEMO / name).read_text())


@unittest.skipUnless((DEMO / "index.json").exists(), "demo folder not built (npm run demo:data)")
class Demo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = {str(f.relative_to(DEMO)) for f in DEMO.rglob("*") if f.is_file()}
        cls.ix, cls.scout = load("index.json"), load("scout.json")

    def test_nothing_outside_the_list(self):
        self.assertEqual(sorted(f for f in self.files if not any(re.fullmatch(p, f) for p in ALLOWED)), [])

    def test_what_is_in_it(self):
        d = self.ix["drills"]
        self.assertEqual(sum(x["defend"] == "Cloud9" and x["kind"] == "call" for x in d), 64)
        self.assertEqual(sum(x["defend"] == "Cloud9" and x["kind"] == "stay" for x in d), 111)
        self.assertEqual(sorted(x["id"] for x in d if x["defend"] != "Cloud9"), [f"split-2775993-r{n}" for n in (14, 16, 19, 22, 23)])
        self.assertEqual([s["id"] for s in self.ix["sessions"][:3]],
                         ["g2-esports-v-mibr-split-2025-05-03", "stay-g2-esports-v-cloud9-ascent-2025-08-17", "nrg-v-cloud9-lotus-2025-08-29"])
        pages = [f for f in self.files if f.startswith("scout/")]
        self.assertEqual(len(pages), 54)
        opp = [p for p in pages if json.loads((DEMO / p).read_text())["opponent"] == "Cloud9"]
        self.assertEqual((len(opp), len(pages) - len(opp)), (28, 26))

    def test_every_link_opens_a_file(self):
        want = set()
        for d in self.ix["drills"]:
            want |= {f"drill-{d['id']}.json", f"map-{d['map']}.json"}
        for s in self.ix["sessions"]:
            want |= {f"drill-{x}.json" for x in s["drills"]}
            if s["kind"] == "match":
                want.add(f"end-{s['id']}.json")
        for folder, sc in (("", self.scout), ("gc/", load("gc/scout.json") if "gc/scout.json" in self.files else {"teams": []})):
            for t in sc["teams"]:
                for m, nights in t["maps"].items():
                    self.assertTrue(nights, f"{t['slug']} {m} has no nights")
                    want |= {f"{folder}scout/{t['slug']}.{m}.{n['series']}.json" for n in nights} | {f"map-{m}.json"}
        maps = {f[4:-5] for f in self.files if f.startswith("map-")}
        want |= {f"quiet-{m}.json" for m in maps if m not in ("summit", "breeze")}  # Quiet sites is VCT only
        want |= {f"floor-{m}-{v}.{e}" for m in maps for v in ("flat", "tilt") for e in ("jpg", "png")}
        self.assertEqual(sorted(want - self.files), [])
        self.assertIn("scout/nrg.haven.2843069.json", self.files)  # the Opponents page that opens first

    def test_game_changers_only_the_15_pages_with_cloud9_gc(self):
        if "gc/scout.json" not in self.files:
            self.skipTest("no Game Changers data")
        self.assertEqual(sorted(f[len("gc/scout/"):-5] for f in self.files if f.startswith("gc/scout/")), GC_PAGES)
        full, demo = json.loads((SRC / "gc" / "scout.json").read_text()), load("gc/scout.json")
        self.assertEqual((demo["pages"], demo["honesty"], demo["demo"]["pages"]), (429, full["honesty"], 15))  # the season's totals stay whole
        self.assertEqual(load("gc/repeats.json"), json.loads((SRC / "gc" / "repeats.json").read_text()))
        self.assertEqual({f for f in self.files if f.startswith("map-")} - {f"map-{m}.json" for m in ("abyss", "ascent", "bind", "corrode", "fracture", "haven", "icebox", "lotus", "pearl", "split", "sunset")},
                         {"map-summit.json"})

    def test_quiet_dots_carry_no_match_and_sit_on_half_a_metre(self):
        for f in (x for x in self.files if re.fullmatch(r"quiet-[a-z]+\.json", x)):
            q = load(f)
            step = 50 * load(f"map-{q['map']}.json")["ground"]["perUnit"]
            for rows in q["clocks"].values():
                for r in rows:
                    self.assertEqual(set(r), {"site", "c", "plant", "P"})
                    for v in [*r["plant"], *(c for p in r["P"] for c in p)]:
                        self.assertAlmostEqual(v / step, round(v / step), delta=0.02)

    def test_quiet_rows_keep_their_number_and_the_counts_are_unchanged(self):
        self.assertEqual(load("quiet.json"), json.loads((SRC / "quiet.json").read_text()))
        for m in ("haven", "lotus"):
            full = json.loads((SRC / f"quiet-{m}.json").read_text())["clocks"]
            self.assertEqual({k: len(v) for k, v in load(f"quiet-{m}.json")["clocks"].items()}, {k: len(v) for k, v in full.items()})

    def test_season_totals_stay_whole(self):
        full_ix = json.loads((SRC / "index.json").read_text())
        full_sc = json.loads((SRC / "scout.json").read_text())
        self.assertEqual(self.ix["method"], full_ix["method"])
        self.assertEqual(self.ix["demo"]["full"], {"drills": 2561, "call": 874, "stay": 1687, "sessions": len(full_ix["sessions"])})
        self.assertEqual((self.scout["pages"], self.scout["honesty"]), (340, full_sc["honesty"]))
        self.assertEqual(load("stay.json"), json.loads((SRC / "stay.json").read_text()))
        self.assertEqual(load("repeats.json"), json.loads((SRC / "repeats.json").read_text()))

    def test_end_of_match_rounds_match_the_full_rows(self):
        # NRG v Cloud9 on Lotus: the earlier quiet rounds per site equal the count from the full, dated rows
        s = next(x for x in self.ix["sessions"] if x["id"] == "nrg-v-cloud9-lotus-2025-08-29")
        start = json.loads((DEMO / f"drill-{s['drills'][0]}.json").read_text())["source"]["start"]
        rows = json.loads((SRC / "quiet-lotus.json").read_text())["clocks"]["1:20"]
        end = load(f"end-{s['id']}.json")
        for q in ("A", "B", "C"):
            self.assertEqual(len(end[q]), sum(r["w"] < start and not r["c"].get(q) for r in rows))


if __name__ == "__main__":
    unittest.main()
