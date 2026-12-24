"""Unit tests for the pipeline's pure rules. Run: npm run test:pipeline"""
import unittest
from collections import Counter

from build import favourite_score, make_sessions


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


def d(opp, start, name, rnd, series="s"):
    return {"opponent": opp, "start": start, "map": name, "round": rnd, "series": series + start}


class Sessions(unittest.TestCase):
    def setUp(self):
        self.drills = (
            [d("MIBR", "2025-05-03T21:00:00Z", "split", n) for n in (23, 14, 16, 17, 19, 22)]
            + [d("Cloud9", "2025-08-17T21:00:00Z", "ascent", n) for n in (8, 2, 3, 5)]
            + [d("MIBR", "2025-05-03T21:00:00Z", "ascent", n) for n in (2, 4, 6, 8, 12)]
            + [d("Sentinels", f"2025-0{m}-01T00:00:00Z", "haven", n) for m in (4, 5, 6, 7) for n in (1, 2, 3)][:11]
            + [d("NRG", "2025-08-31T00:00:00Z", "lotus", n) for n in (14, 15)]
            + [d("Paper Rex", "2025-06-13T00:00:00Z", "split", 6)]
        )
        self.s = make_sessions(self.drills)

    def test_hand_picked_matches_first_in_order(self):
        self.assertEqual([x["id"] for x in self.s[:3]],
                         ["g2-mibr-split-2025-05-03", "g2-cloud9-ascent-2025-08-17", "g2-mibr-ascent-2025-05-03"])
        self.assertEqual([x["round"] for x in self.s[0]["drills"]], [14, 16, 17, 19, 22, 23])

    def test_then_by_map_in_date_order_split_evenly(self):
        rest = self.s[3:]
        self.assertEqual([x["id"] for x in rest], ["haven-1", "haven-2", "split-1", "lotus-1"])
        self.assertEqual([len(x["drills"]) for x in rest[:2]], [6, 5])
        starts = [x["start"] for x in rest[0]["drills"] + rest[1]["drills"]]
        self.assertEqual(starts, sorted(starts))

    def test_every_drill_once(self):
        self.assertEqual(sum(len(x["drills"]) for x in self.s), len(self.drills))


if __name__ == "__main__":
    unittest.main()
