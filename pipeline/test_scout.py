"""The scouting numbers: the rules on small cases, then every total and every page against the second
session's reference (copied into scout_expected.json, because internal/ never goes into a commit)."""
import hashlib
import json
import unittest
from pathlib import Path

import scout as S
from paths import DATA, OUT

EXPECTED = json.loads((Path(__file__).parent / "scout_expected.json").read_text())


def cast(w, s, n, xy, p="p1", agent="viper", team="T"):
    """A use: (start, series, round, pos, player, agent, team, t)."""
    return (w, s, (s, "g", n), (xy[0], xy[1], 0), p, agent, team, 10.0)


class Habits(unittest.TestCase):
    def test_a_tie_for_the_favourite_spot_goes_to_the_earliest_cast(self):
        # four rounds at (0, 0), four at (5000, 0): a tie; the first cast was at (5000, 0)
        e = [cast("2025-01-01", "s1", 1, (5000, 0))] + [cast("2025-01-01", "s1", n, (0, 0)) for n in (2, 3, 4, 5)] \
            + [cast("2025-02-01", "s2", n, (5000, 0)) for n in (1, 2, 3)]
        ctr, hit, of, matches = S.habit(e)
        self.assertEqual(ctr[:2], (5000, 0))
        self.assertEqual((hit, of, matches), (4, 8, 2))

    def test_too_few_rounds_or_one_match_is_no_habit(self):
        self.assertIsNone(S.habit([cast("2025-01-01", "s1", n, (0, 0)) for n in range(6)] + [cast("2025-02-01", "s2", 1, (0, 0))]))  # 7 rounds
        self.assertIsNone(S.habit([cast("2025-01-01", "s1", n, (0, 0)) for n in range(12)]))  # one match
        self.assertIsNotNone(S.habit([cast("2025-01-01", "s1", n, (0, 0)) for n in range(7)] + [cast("2025-02-01", "s2", 1, (0, 0))]))

    def test_within_3_m_height_ignored(self):
        self.assertTrue(S.near((0, 0, 0), (299, 0, 900)))
        self.assertFalse(S.near((0, 0), (300, 0)))

    def test_shared_at_exactly_25_points_is_not_shared(self):
        self.assertFalse(S.shared(0.5, (5, 20)))   # 50% against 25%: exactly 25 points above
        self.assertTrue(S.shared(0.5, (6, 20)))    # 50% against 30%
        self.assertFalse(S.shared(0.5, (7, 14)))   # fewer than 15 other rounds: can't be called shared

    def test_the_lower_edge_belongs_to_the_group(self):
        self.assertEqual([S.band_of(q) for q in (0.39, 0.4, 0.5, 0.7999, 0.8, 1.0)], [0, 1, 2, 4, 5, 5])
        self.assertEqual([S.band_of(q, S.OP_BANDS) for q in (0.59, 0.6, 0.8)], [0, 1, 2])

    def test_expect_is_too_early_under_50_rounds_and_uses_earlier_matches_only(self):
        Z = [dict(w="2025-01-01", e=9, en=10, h=40, n=49), dict(w="2025-02-01", e=9, en=10, h=1, n=1), dict(w="2025-03-01", e=9, en=10, h=50, n=50)]
        X = S.Expect(Z)
        self.assertEqual(X.at(0.9, "2025-01-15"), (None, [40, 49]))
        self.assertEqual(X.at(0.9, "2025-02-15"), (41 / 50, [41, 50]))
        self.assertEqual(X.at(0.9, "2025-03-01")[1], [41, 50])  # a match starting that moment is not before it


def rnd(s, n, players, agents, team="T", m="haven"):
    return dict(series=s, game="g" + s, map=m, n=n, sides={team: "defender", "X": "attacker"}, names={team: "Team", "X": "Other"},
                players=players + ["x1"], ops=set(), agent={**agents, "x1": "jett"}, pname={p: p for p in players + ["x1"]},
                team={**{p: team for p in players}, "x1": "X"}, casts=[])


class Pages(unittest.TestCase):
    START = {"s1": "2025-01-01", "s2": "2025-02-01", "s3": "2025-03-01", "s4": "2025-04-01"}

    def book(self, U):
        return S.Book(U, {}, lambda s: self.START[s])

    def test_the_line_up_is_the_last_match_before_the_night_on_any_map(self):
        five = ["a", "b", "c", "d", "e"]
        U = [rnd("s1", 1, five, dict.fromkeys(five, "sova")), rnd("s2", 1, five, dict.fromkeys(five, "sova")),
             rnd("s3", 1, ["a", "b", "c", "d", "f"], dict.fromkeys("abcdf", "sova"), m="bind"), rnd("s4", 1, five, dict.fromkeys(five, "sova"))]
        bk = self.book(U)
        self.assertEqual(bk.nights("T", "haven"), [("2025-04-01", "s4")])
        last = bk.last_lineup("T", "2025-04-01")
        self.assertEqual(last[1], "s3")
        self.assertEqual(sorted(bk.line["T"][last]), ["a", "b", "c", "d", "f"])
        # a, b, c and d all played Sova last on Haven, in the same match: one is named (the tie goes to the
        # name last in text order), the others stay open; f never played Haven; e is not in the last line-up
        self.assertEqual(dict(bk.likely_five("T", "haven", "2025-04-01")), {"a": "?", "b": "?", "c": "?", "d": "sova", "f": None})

    def test_two_players_on_one_agent_the_older_one_stays_open(self):
        U = [rnd("s1", 1, ["a", "b"], {"a": "omen", "b": "sova"}), rnd("s2", 1, ["a", "b"], {"a": "jett", "b": "omen"}),
             rnd("s3", 1, ["a", "b"], {"a": "jett", "b": "omen"}, m="bind"), rnd("s4", 1, ["a", "b"], {"a": "omen", "b": "omen"}, m="bind")]
        bk = self.book(U)
        # on Haven, a last played Jett (s2) and b last played Omen (s2): both named
        self.assertEqual(dict(bk.likely_five("T", "haven", "2025-05-01")), {"a": "jett", "b": "omen"})
        U[1] = rnd("s2", 1, ["a", "b"], {"a": "sova", "b": "omen"})
        U[0] = rnd("s1", 1, ["a", "b"], {"a": "omen", "b": "sova"})
        bk = self.book(U)
        self.assertEqual(dict(bk.likely_five("T", "haven", "2025-05-01")), {"a": "sova", "b": "omen"})
        U[1] = rnd("s2", 1, ["a"], {"a": "omen"})
        bk = self.book(U)
        # a: Omen in s2; b: Sova in s1. Different agents again
        self.assertEqual(dict(bk.likely_five("T", "haven", "2025-05-01")), {"a": "omen", "b": "sova"})
        U[0] = rnd("s1", 1, ["a", "b"], {"a": "omen", "b": "omen"})
        bk = self.book(U)
        # a played Omen in s2, b played Omen in s1: b's is older, so b stays open
        self.assertEqual(dict(bk.likely_five("T", "haven", "2025-05-01")), {"a": "omen", "b": "?"})


def _hash(o):
    return hashlib.sha1(json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()[:12]


class Reference(unittest.TestCase):
    """Every number against the reference. Needs the GRID data (about a minute the first time)."""
    sc = None

    @classmethod
    def setUpClass(cls):
        if not (DATA / "val-ability-supplements").exists() or not (OUT / "cache" / "rounds-top.pkl").exists():
            raise unittest.SkipTest("no GRID data or no rounds cache: run npm run data")
        cls.sc = S.Scout()
        cls.pages = list(cls.sc.pages())

    def test_extraction(self):
        t = S.extraction_totals(self.sc.U, self.sc.use)
        e = EXPECTED["extraction"]
        self.assertEqual([t["rounds"], t["casts"], t["buy"], t["exact"], t["counted"], t["habits"], t["operator"]],
                         [e["rounds"], e["casts"], e["casts in the buy phase"], e["casts with the exact position"],
                          e["casts that count (after leaving out ultimates, moves, heals, weapons and far landings)"],
                          e["habits (player, agent, ability, map, half)"], e["Operator holds at round start on defence"]])

    def test_the_forecast_table(self):
        self.assertEqual([len(self.sc.pairs), len(self.sc.pairs) - len(self.sc.Z)], EXPECTED["pairs"])
        for i, (a, b) in enumerate(S.BANDS):
            z = [x for x in self.sc.Z if a <= S.own(x) < b]
            want = EXPECTED["table"][f"{round(100 * a)} to {round(100 * min(b, 1))}%"]
            self.assertEqual([len(z), [sum(x["h"] for x in z), sum(x["n"] for x in z)]], [want["pairs"], want["cameBack"]])
        OW = self.sc.OW
        self.assertEqual([sum(x[2] for x in OW), sum(x[3] for x in OW)], EXPECTED["operator"]["all"])

    def test_page_totals(self):
        C9 = next(t for t, n in self.sc.book.teams.items() if n == "Cloud9")
        for lab, z in (("all teams", self.pages), ("Cloud9's opponents", [p for p in self.pages if self.sc.book.opp.get((p[3], p[0])) == C9]),
                       ("Cloud9 as the opponent", [p for p in self.pages if p[0] == C9])):
            h = S.honesty([x for p in z for x in S.shown(p[4])])
            want = EXPECTED["pageTotals"][lab]
            self.assertEqual([len(z), sum(bool(S.shown(p[4])) for p in z), h["findings"], h["notUsed"], h["rounds"], h["said"], h["cameBack"], h["plain"], h["miss"]],
                             [want["pages"], want["pages with a finding"], want["findings"], want["not used that night"], want["rounds"], want["Expect said"],
                              want["came back"], want["plain percentages said"], want["average miss per finding, points"]], lab)

    def test_every_finding_on_every_page(self):
        bk, sc = self.sc.book, self.sc
        short = lambda n: n.replace(" Esports", "").replace(" eSports", "")
        row = lambda x, then: [("defending" if x["side"] == "defender" else "attacking"), bk.names[x["p"]], x["ag"], x["a"], x["e"], x["en"], *x["o"],
                               None if x["x"] is None else round(x["x"], 3), *([x["h"], x["n"]] if then else [])]
        mine = {}
        for t, m, w, s, pg in self.pages:
            o = S.operator_of_page(sc.H, sc.OW, t, m, w, s)
            mine[f"{short(bk.teams[t])} | {m} | {s}"] = _hash([[row(x, True) for x in S.shown(pg)], S.left_out(pg),
                                                               o and [bk.names[o["p"]], o["c"], o["n"], o["back"], o["nn"]],
                                                               [[bk.names[p], a] for p, a in bk.likely_five(t, m, w)]])
        self.assertEqual(len(mine), 340)
        self.assertEqual([k for k in EXPECTED["pages"] if mine.get(k) != EXPECTED["pages"][k]], [])
        now = {}
        for (t, m) in bk.played:
            pg = bk.habits(t, m, "9999", None, sc.expect)
            if pg is not None:
                now[f"{short(bk.teams[t])} | {m}"] = _hash([row(x, False) for x in S.shown(pg)])
        self.assertEqual(now, EXPECTED["allFootage"])

    def test_team_style(self):
        """A team's tempo carries over by about 3.6 s: the slope times the spread of teams before."""
        W, r = EXPECTED["teamStyle"], S.team_style(self.sc.rounds, self.sc.when)
        self.assertEqual((r["slope"], r["correlation"], r["spread"], r["carried"], r["pairs"]),
                         (W["slope"], W["correlation"], W["spread of teams before, seconds"], W["carried over, seconds (slope x spread)"], W["pairs"]))

    def test_what_repeats(self):
        r = self.sc.repeats()
        W = EXPECTED["repeats"]
        pick = lambda v: {k: v[k] for k in ("before", "nextMatch", "everyoneElsesFavourite") if k in v}
        self.assertEqual({k: r["agent"][k] for k in ("nextMatch", "everyoneElsesFavourite")}, W["the agent they played the last time on this map"])
        for key, lab in (("site", "the site they plant"), ("spike", "where the spike goes down, within 2 m"), ("defenders", "defenders on each side at 1:20"),
                         ("attackers", "attackers on each side at 1:20"), ("operator-side0", "the side the Operator holds, first 20 s"),
                         ("operator-spot0", "the callout the Operator holds, first 20 s"), ("operator-side1", "the side the Operator holds, 20 to 40 s"),
                         ("operator-spot1", "the callout the Operator holds, 20 to 40 s")):
            self.assertEqual(pick(r[key]), W[lab], lab)
        spots = [r[f"spot{i}"] for i in range(1, 6)]
        n = sum(s["nextMatch"][1] for s in spots)
        self.assertEqual({"before": round(sum(s["before"] * s["nextMatch"][1] for s in spots) / n, 3), "nextMatch": [sum(s["nextMatch"][0] for s in spots), n],
                          "everyoneElsesFavourite": [sum(s["everyoneElsesFavourite"][i] for s in spots) for i in (0, 1)]}, W["their own utility spots, 40% or more before"])
        for i, (a, b) in enumerate(S.BANDS):
            self.assertEqual(r[f"spot{i}"]["everyoneElsesFavourite"], EXPECTED["table"][f"{round(100 * a)} to {round(100 * min(b, 1))}%"]["everyoneElsesFavourite"])

    def test_the_likely_five(self):
        bk = self.sc.book
        named = right = allfive = openn = unseen = 0
        for t, m, w, s, _ in self.pages:
            five = bk.likely_five(t, m, w)
            real = {p: bk.agent[(p, m)][(w, s)].most_common(1)[0][0] for p in bk.line[t][(w, s)] if (w, s) in bk.agent.get((p, m), {})}
            g = [(p, a) for p, a in five if a not in (None, "?")]
            named += len(g)
            right += sum(real.get(p) == a for p, a in g)
            allfive += len(g) == 5 and all(real.get(p) == a for p, a in g)
            openn += sum(a == "?" for _, a in five)
            unseen += sum(a is None for _, a in five)
        e = EXPECTED["likelyFive"]
        self.assertEqual([named, right, allfive, openn, unseen], [e["agents named"], e["right"], e["all five right"], e["left open (two on one agent)"], e["not seen on this map before"]])

    def test_nrg_on_haven(self):
        sc, bk = self.sc, self.sc.book
        want = EXPECTED["nrgHaven"]
        t, m, w, s, pg = next(p for p in self.pages if p[3] == want["series"] and p[1] == "haven" and bk.teams[p[0]] == "NRG")
        f = S.shown(pg)
        self.assertEqual([[bk.names[x["p"]], x["a"], [x["e"], x["en"]], round(x["x"], 3), x["frm"], [x["h"], x["n"]]] for x in f],
                         [[q["player"], q["ability"], q["before"], q["expect"], q["expectFrom"], q["then"]] for q in want["findings"]])
        o = S.operator_of_page(sc.H, sc.OW, t, m, w, s)
        self.assertEqual([bk.names[o["p"]], [o["c"], o["n"]], o["rounds"], round(o["x"], 3), o["frm"], [o["back"], o["nn"]], o["matchRounds"], [o["withOne"], o["rounds"]]],
                         [want["operator"][k] for k in ("player", "before", "rounds", "expect", "expectFrom", "after", "matchRounds", "roundsWithOne")])


if __name__ == "__main__":
    unittest.main()
