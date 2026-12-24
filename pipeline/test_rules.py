"""Unit tests for the pipeline's pure rules. Run: npm run test:pipeline"""
import unittest
from collections import Counter

import json

from build import favourite_score, local_day, make_sessions
from paths import OUT


class FavouriteScore(unittest.TestCase):
    def test_clear_favourite(self):
        self.assertEqual(favourite_score(Counter(A=14, B=8), "A"), 1)
        self.assertEqual(favourite_score(Counter(A=14, B=8), "B"), 0)

    def test_two_way_tie_scores_half_for_either_tied_site(self):
        # round 14 on Split: A 14, B 14 earlier rounds
        self.assertEqual(favourite_score(Counter(A=14, B=14), "B"), 0.5)
        self.assertEqual(favourite_score(Counter(A=14, B=14), "A"), 0.5)

    def test_three_site_tie(self):
        c = Counter(A=5, B=5, C=2)
        self.assertEqual(favourite_score(c, "A"), 0.5)
        self.assertEqual(favourite_score(c, "C"), 0)
        self.assertAlmostEqual(favourite_score(Counter(A=3, B=3, C=3), "C"), 1 / 3)

    def test_no_earlier_rounds(self):
        self.assertEqual(favourite_score(Counter(), "A"), 0)


def d(attack, defend, start, name, rnd, series="s"):
    return {"attack": attack, "defend": defend, "start": start, "day": local_day(start, "VCT Americas"), "map": name, "round": rnd, "series": series + start}


class Sessions(unittest.TestCase):
    def setUp(self):
        self.drills = (
            [d("G2 Esports", "MIBR", "2025-05-03T21:00:00Z", "split", n) for n in (23, 14, 16, 19, 22)]
            + [d("NRG", "Cloud9", "2025-08-30T00:00:00Z", "lotus", n) for n in (23, 15, 19, 20)]
            + [d("G2 Esports", "Cloud9", "2025-08-17T21:00:00Z", "ascent", n) for n in (8, 2, 3, 5)]
            + [d("Sentinels", "Cloud9", "2025-07-01T00:00:00Z", "haven", n) for n in (4, 9)]
            + [d("100 Thieves", "Cloud9", "2025-04-01T00:00:00Z", "bind", 3)]
            + [d("Sentinels", "LOUD", f"2025-0{m}-01T00:00:00Z", "ascent", n) for m in (4, 5, 6, 7) for n in (1, 2, 3)][:11]
            + [d("KRÜ Esports", "MIBR", "2025-06-13T00:00:00Z", "split", 6)]
        )
        self.s = make_sessions(self.drills)

    def test_hand_picked_matches_first_and_public(self):
        self.assertEqual([x["id"] for x in self.s[:3]], [
            "g2-esports-v-mibr-split-2025-05-03", "g2-esports-v-cloud9-ascent-2025-08-17", "nrg-v-cloud9-lotus-2025-08-29"])
        self.assertEqual([x["round"] for x in self.s[0]["drills"]], [14, 16, 19, 22, 23])
        self.assertEqual([x["public"] for x in self.s], [True, True, True] + [False] * (len(self.s) - 3))

    def test_then_every_other_match_the_focus_team_defended_in_date_order(self):
        self.assertEqual([(x["defend"], x["map"]) for x in self.s[3:5]], [("Cloud9", "bind"), ("Cloud9", "haven")])

    def test_then_by_attacking_team_and_map_in_near_equal_parts(self):
        rest = self.s[5:]
        self.assertEqual([x["id"] for x in rest], ["kru-esports-split-1", "sentinels-ascent-1", "sentinels-ascent-2"])
        self.assertEqual([len(x["drills"]) for x in rest[1:]], [6, 5])
        starts = [x["start"] for x in rest[1]["drills"] + rest[2]["drills"]]
        self.assertEqual(starts, sorted(starts))

    def test_every_drill_once(self):
        self.assertEqual(sum(len(x["drills"]) for x in self.s), len(self.drills))


class LocalDates(unittest.TestCase):
    """Dates show where the match was played; the UTC start only orders them."""

    def test_local_day(self):
        from grid import read_csv
        from paths import DATA
        f = DATA / "val" / "series.csv"
        if not f.exists():
            self.skipTest("no GRID data")
        rows = {s["series_id"]: s for s in read_csv(f) if s["event"].startswith(("VCT", "VALORANT Masters"))}
        self.assertEqual(len(rows), 130)
        day = lambda k: local_day(rows[k]["scheduled_start"], rows[k]["event"])
        self.assertEqual(day("2843069"), "2025-08-29")  # NRG v Cloud9: Friday 29 August, 17:00 in Los Angeles
        self.assertEqual(day("2819704"), "2025-08-17")
        self.assertEqual(day("2775993"), "2025-05-03")
        self.assertEqual(sum(day(k) != s["scheduled_start"][:10] for k, s in rows.items()), 50)


class BuiltTotals(unittest.TestCase):
    """The pipeline's output against the reference totals (needs a build: npm run data)."""

    def setUp(self):
        f = OUT / "derived" / "index.json"
        if not f.exists():
            self.skipTest("no build to check: run npm run data")
        self.m = json.loads(f.read_text())["method"]

    def test_backtest_totals(self):
        want = {
            "testable": (2048, 3059, 2093, 1460.5),
            "sure": (1029, 1231, 1026, 671.5),
            "unsure": (1019, 1828, 1067, 789.0),
            "drills": (727, 874, 724, 486.5),
        }
        for k, (right, of, counting, favourite) in want.items():
            got = self.m[k]
            self.assertEqual((got["right"], got["of"], got["counting"], got["favourite"]), (right, of, counting, favourite), k)

    def test_drills_by_map(self):
        want = {"abyss": (18, 23), "ascent": (72, 89), "bind": (35, 42), "corrode": (27, 34), "fracture": (37, 41),
                "haven": (68, 87), "icebox": (133, 150), "lotus": (83, 107), "pearl": (111, 129), "split": (95, 110), "sunset": (48, 62)}
        self.assertEqual({k: (v["right"], v["of"]) for k, v in self.m["byMap"].items()}, want)

    def test_quiet_table(self):
        """Quiet sites at six clock times: planted there anyway, of the quiet rounds."""
        q = json.loads((OUT / "derived" / "quiet.json").read_text())
        want = {"1:30": (784, 4012), "1:20": (648, 3589), "1:10": (501, 2750), "1:00": (355, 2212), "0:50": (226, 1701), "0:40": (148, 1258)}
        for clock, total in want.items():
            cells = [v[clock] for S in q["table"].values() for v in S.values()]
            self.assertEqual((sum(c[0] for c in cells), sum(c[1] for c in cells)), total, clock)
        self.assertEqual(q["table"]["ascent"]["A"]["1:20"], [41, 136])
        self.assertEqual(q["table"]["split"]["A"]["1:20"], [5, 74])
        self.assertEqual(q["table"]["sunset"]["B"]["1:20"], [69, 163])
        self.assertEqual(q["table"]["lotus"]["B"]["1:20"], [85, 504])
        mid = {g: [0, 0] for g in ("none", "one or two", "three or more")}
        for G in q["byMid"].values():
            for g, v in G.items():
                mid[g][0] += v[0]
                mid[g][1] += v[1]
        self.assertEqual(mid, {"none": [67, 882], "one or two": [149, 786], "three or more": [248, 692]})
        self.assertEqual(sorted({k.split()[0] for k in q["table"]} - {k.split()[0] for k in q["byMid"]}), ["bind", "fracture", "lotus"])


if __name__ == "__main__":
    unittest.main()


class LetterSpots(unittest.TestCase):
    """Every site letter has one fixed spot: on floor, near its plants, on its own side."""

    def test_every_site_has_a_fixed_spot(self):
        import math
        from build import Frame, Regions, map_meta
        from letters import LARGE, SEARCH, SMALL, floor_mask
        from parse import load_top_rounds
        files = sorted((OUT / "derived").glob("map-*.json"))
        cache = OUT / "cache" / "rounds-top.pkl"
        if not files or not cache.exists():
            self.skipTest("no built maps")
        rounds = load_top_rounds()
        self.assertEqual(len(files), 11)
        for f in files:
            m = json.loads(f.read_text())
            n, keep = floor_mask(m["fine"])
            meta = map_meta(m["map"])
            frame, reg = Frame(meta), Regions(meta)
            plants = [(reg.site(r.plant["at"]), *frame(*r.plant["at"])) for r in rounds
                      if r.map == m["map"] and r.plant and r.plant["at"]]
            every = m["sites"] + m["callouts"]
            for s in m["sites"]:
                where = f'{m["map"]} {s["super"]}'
                x, y = s["letter"]
                for size in (SMALL, LARGE):
                    hw, hh = size * 0.36, size * 0.5
                    on = sum(keep[math.floor((y + b / 4 * hh) * n) * n + math.floor((x + a / 4 * hw) * n)]
                             for a in range(-4, 5) for b in range(-4, 5)) / 81
                    self.assertGreaterEqual(on, 0.95, where)
                P = [(px, py) for q, px, py in plants if q == s["super"]]
                mid = min(P, key=lambda p: sum(math.hypot(o[0] - p[0], o[1] - p[1]) for o in P))
                self.assertLessEqual(math.hypot(x - mid[0], y - mid[1]), SEARCH + 1e-6, where)
                near = min(every, key=lambda c: (c["at"][0] - x) ** 2 + (c["at"][1] - y) ** 2)
                self.assertEqual(near["super"], s["super"], where)
