"""The second competition, Game Changers NA: kept apart from VCT, and every number against the second
session's reference (copied into gc_expected.json, because internal/ never goes into a commit)."""
import contextlib
import dataclasses
import io
import json
import unittest
import unittest.mock
from pathlib import Path

import parse as P
import scout as S
from paths import DATA, OUT

EXPECTED = json.loads((Path(__file__).parent / "gc_expected.json").read_text())
GC_OUT = OUT / "derived" / "gc"


class Apart(unittest.TestCase):
    def test_no_game_changers_data_is_one_line_and_no_files(self):
        gone = dataclasses.replace(P.GC, folder=Path("/nowhere/presnap-gc-data"))
        with unittest.mock.patch.object(P, "GC", gone), contextlib.redirect_stdout(io.StringIO()) as said:
            S.write_gc(Path("/nowhere/derived"))
        self.assertEqual(said.getvalue().count("\n"), 1)
        self.assertIn("no Game Changers data", said.getvalue())

    def test_a_name_of_only_symbols_still_has_a_link(self):
        w = S.Writer.__new__(S.Writer)
        w.bk = type("Book", (), {"teams": {"4557": "^-^", "55261": ":3"}})()
        import build as B
        w.B = B
        self.assertEqual([w.team("4557")["slug"], w.team("55261")["slug"]], ["team-4557", "3"])

    def test_a_loose_piece_off_the_main_floor_is_dropped(self):
        import build as B
        n = 192
        hits = [0] * (n * n)
        for j in range(40, 120):
            for i in range(40, 120):
                hits[j * n + i] = 5          # the floor
        for j in range(60, 70):
            for i in range(150, 160):
                hits[j * n + i] = 2          # a piece 30 cells away
        hits[50 * n + 121] = 1               # 2 cells off the floor: still the floor (the closing reach)
        kept = B.main_floor(hits, n)
        self.assertEqual(sum(1 for h in kept[60 * n + 150:60 * n + 160] if h), 0)
        self.assertEqual(kept[50 * n + 121], 1)
        self.assertEqual(sum(kept), sum(hits) - 2 * 100)

    def test_two_competitions_two_caches_two_folders(self):
        self.assertNotEqual(P.VCT.rounds_cache, P.GC.rounds_cache)
        self.assertNotEqual(P.VCT.casts_cache, P.GC.casts_cache)
        self.assertEqual((P.VCT.out, P.GC.out), ("", "gc"))
        self.assertEqual((P.VCT.focus, P.GC.focus), ("Cloud9", "Cloud9 GC"))

    @unittest.skipUnless((DATA / "val" / "series.csv").exists(), "no GRID starter data")
    def test_the_events_do_not_overlap(self):
        rows = P.read_csv(DATA / "val" / "series.csv")
        vct = {s["series_id"] for s in rows if s["event"].startswith(P.VCT.events)}
        gc = {s["series_id"] for s in rows if s["event"].startswith(P.GC.events)}
        self.assertEqual((len(vct), len(gc), len(vct & gc)), (130, EXPECTED["matches"], 0))


class Reference(unittest.TestCase):
    """Needs the Game Changers data and npm run data (about four minutes the first time)."""
    sc = None

    @classmethod
    def setUpClass(cls):
        if not (P.GC.folder / "val").is_dir() or not (OUT / "cache" / P.GC.rounds_cache).exists() or not (GC_OUT / "scout.json").exists():
            raise unittest.SkipTest("no Game Changers data or no build: run npm run data")
        cls.sc = S.Scout(comp=P.GC)
        cls.pages = list(cls.sc.pages())

    def test_only_game_changers_matches_are_read(self):
        events = {s["series_id"]: s["event"] for s in P.read_csv(DATA / "val" / "series.csv")}
        self.assertTrue(all(events[r["series"]].startswith("Game Changers NA") for r in self.sc.U))
        self.assertTrue(all(events[r.series].startswith("Game Changers NA") for r in self.sc.rounds))
        self.assertEqual((len({r.series for r in self.sc.rounds}), len(self.sc.U)), (EXPECTED["matches with rounds"], EXPECTED["rounds"]))

    def test_what_repeats(self):
        rep = self.sc.repeats()
        for k, v in EXPECTED["repeats"].items():
            self.assertEqual(rep[k], v, k)

    def test_page_totals(self):
        self.assertEqual(len(self.pages), EXPECTED["nights"])
        self.assertEqual(S.honesty([x for p in self.pages for x in S.shown(p[4])]), EXPECTED["honesty"])

    def test_the_files(self):
        files = [f.name for f in (GC_OUT / "scout").glob("*.json")]
        self.assertFalse([f for f in files if f.startswith(".")])  # every team has a link
        self.assertEqual(len(files), EXPECTED["pages"] + 9)  # the reference's 608 left out "^-^"'s 9 pages, hidden as dot files
        summary = json.loads((GC_OUT / "scout.json").read_text())
        self.assertEqual((summary["pages"], summary["honesty"]), (EXPECTED["nights"], EXPECTED["honesty"]))
        self.assertEqual(json.loads((GC_OUT / "repeats.json").read_text())["agent"], EXPECTED["repeats"]["agent"])

    def test_the_15_pages_with_cloud9_gc(self):
        for key, want in EXPECTED["cloud9GcNights"].items():
            pg = json.loads((GC_OUT / "scout" / f"{key}.json").read_text())
            got = [dict(half=f["side"], player=f["player"], agent=f["agent"], ability=f["ability"], place=f["place"], before=f["before"],
                        others=f["others"], expect=f["expect"], then=f["then"]) for f in pg["findings"]]
            self.assertEqual(got, want["findings"], key)
            if want["operator"] is None:
                self.assertIsNone(pg["operator"], key)
            else:
                self.assertEqual({k: pg["operator"][k] for k in want["operator"]}, want["operator"], key)

    def test_sarie_on_lotus_match_by_match(self):
        pg = json.loads((GC_OUT / "scout" / "cloud9-gc.lotus.2972936.json").read_text())
        f = next(f for f in pg["findings"] if f["player"] == "sarie" and f["ability"] == "toxic-screen")
        self.assertEqual((f["side"], f["place"], f["before"], f["others"], f["then"], round(f["expect"] * 10)), ("attacker", "A Lobby", [71, 86], [0, 482], [8, 8], 7))
        self.assertEqual([[b["date"], sum(b["rounds"]), len(b["rounds"])] for b in f["by"]],
                         [[d.split(" ")[0], hit, of] for d, hit, of in EXPECTED["sarieLotusSmokeWallByMatch"]])
        # sarie's two matches for Ghost Gaming: who they were against, and with whom
        self.assertEqual([(b["opp"], b.get("with")) for b in f["by"][:3]],
                         [("Shopify Rebellion Gold", "Ghost Gaming"), ("Shopify Rebellion Gold", "Ghost Gaming"), ("ROSO GC", None)])


class FormerTeams(unittest.TestCase):
    """A player who changed team: every earlier match in the strip names its real opponent and the team they were with."""
    def check(self, folder: Path, lab: str):
        if not (folder / "scout.json").exists():
            self.skipTest("no build: run npm run data")
        seen, own, extra = {}, [], []
        want = {tuple(e) for e in EXPECTED["formerTeams"][lab]}
        for f in (folder / "scout").glob("*.json"):
            pg = json.loads(f.read_text())
            for x in pg["findings"]:
                for b in x["by"]:
                    self.assertNotEqual(b["opp"], "?", f.name)
                    key = (pg["team"]["name"], x["player"], b["series"])
                    seen.setdefault(key, set()).add(b.get("with"))
                    if "with" in b:
                        self.assertNotEqual(b["with"], pg["team"]["name"], f.name)
                        if b["opp"] == pg["team"]["name"]:
                            own.append(f.name)  # they played against the page's team; the old strip named their own team as the opponent
                        elif key not in want:
                            extra.append(key)
        self.assertEqual(want - set(seen), set())
        # every match the reference found now says who the player was with, unless that team has the page's name (two ids, one team)
        self.assertEqual({k for k in want if None in seen[k]}, {k for k in want if k[0] == "Shopify Rebellion Gold"})
        self.assertEqual({k[0] for k in extra}, {"^-^"} if extra else set())  # the reference didn't see "^-^"'s hidden pages
        return own

    def test_vct(self):
        self.assertEqual(self.check(OUT / "derived", "VCT"), [])

    def test_game_changers(self):
        self.assertEqual(len(self.check(GC_OUT, "Game Changers")), 12)


if __name__ == "__main__":
    unittest.main()
