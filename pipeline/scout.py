"""The scouting page's numbers (job 4, D1): every ability cast, each player's habits, Expect, the pages.

The finding behind it: players repeat, plans don't. A habit is one player, on one agent, with one
ability, on one map, in one half. Its favourite spot and its share come only from matches that
started before the night; Expect is how often habits of that strength came back in the next match,
counted over matches before the night too.

Reads the GRID feeds and the ability supplements (outside the repo); writes only to PRESNAP_OUT_DIR.
"""
from __future__ import annotations

import collections
import json
import math
import pickle
import sys
import time
from multiprocessing import Pool
from pathlib import Path

from compression import zstd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from grid import read_csv, ts  # noqa: E402
from paths import DATA, OUT  # noqa: E402

C = collections.Counter

# ── what counts ─────────────────────────────────────────────────────────────
# Left out, because where the player stood would mean nothing: ultimates; moves, heals and
# weapons; and abilities that land far from the player.
ULTIMATES = {"hunter's-fury", "showstopper", "armageddon", "nightfall", "steel-garden", "rolling-thunder", "neural-theft",
             "viper's-pit", "lockdown", "null-cmd", "orbital-strike", "reckoning", "thrash", "annihilation", "kill-contract",
             "resurrection", "convergent-paths", "not-dead-yet", "from-the-shadows", "dimensional-drift", "seekers"}
SELF = {"tailwind", "updraft", "cloudburst", "high-gear", "blast-pack", "shrouded-step", "gatecrash", "fakeout", "fast-lane",
        "stim-beacon", "regrowth", "healing-orb", "devour", "dismiss", "double-tap", "refract", "headhunter", "light-speed",
        "rendezvous", "pick-me-up"}
FAR = {"dark-cover", "stars", "nebula-dissipate", "gravity-well", "nova-pulse", "sky-smoke", "ruse", "guided-salvo"}
LEFT_OUT = ULTIMATES | SELF | FAR

NEAR = 300            # a cast within 3 m (game units, height ignored) is at the same spot
LEAST_ROUNDS = 8      # a habit needs 8 earlier rounds ...
LEAST_MATCHES = 2     # ... in 2 matches
OTHERS_KNOWN = 15     # rounds by other players needed before a habit can be called shared
SHARED_MARGIN = 0.25  # shared: the player's share is less than 25 points above everyone else's
SHOWN = 0.4           # findings start at 40%
PER_HALF = 5          # at most five findings for each half
EXPECT_LEAST = 50     # with fewer rounds in a group, Expect is "too early"
BANDS = ((0.0, 0.4), (0.4, 0.5), (0.5, 0.6), (0.6, 0.7), (0.7, 0.8), (0.8, 1.01))
OP_BANDS = ((0.0, 0.6), (0.6, 0.8), (0.8, 1.01))
OP_LAST = 3           # the Operator's usual holder: the team's last 3 matches, any map


def band_of(q: float, bands=BANDS) -> int:
    return next(i for i, (a, b) in enumerate(bands) if a <= q < b)


def near(a, b, r: float = NEAR) -> bool:
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 < r * r


# ── 1. every cast, from the start of the buy phase to the end of the round ──────

def parse_casts(args) -> list[dict]:
    """One match: per round, who played what, who held an Operator at barrier drop, and every cast.
    A cast takes the supplement's position and view when its quality is "ok", else the in-game position."""
    sid, path, valid, folder = args
    sup = {}
    with zstd.open(Path(folder) / "val-ability-supplements" / f"{sid}.jsonl.zst", "rt", encoding="utf-8") as f:
        for line in f:
            o = json.loads(line)
            if o["grid_event_id"]:
                sup[o["grid_event_id"]] = o
    out: list[dict] = []
    cur = None
    pending: list[dict] = []
    side: dict[str, str] = {}
    names: dict[str, str] = {}
    pteam: dict[str, str] = {}
    pname: dict[str, str] = {}
    pagent: dict[str, str] = {}
    rolled: set[str] = set()
    buying = False
    with zstd.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            env = json.loads(line)
            t = ts(env["occurredAt"])
            for e in env["events"]:
                ty = e["type"]
                if ty == "series-!started-game":
                    rolled.add(e["target"]["id"])
                gs = (e.get("seriesState") or {}).get("games") or []
                g = gs[-1] if gs else None
                if g:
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
                                pagent[p["id"]] = p["character"].get("name") or p["character"]["id"]
                if ty == "round-started-freezetime":
                    buying, pending = True, []
                if ty == "round-ended-freezetime" and g:
                    buying = False
                    players = [p["id"] for tm in g["teams"] for p in tm["players"]]
                    ops = {p["id"] for tm in g["teams"] for p in tm["players"]
                           if "operator" in [i["id"] for i in (p.get("inventory") or {}).get("items", [])]}
                    cur = dict(series=sid, game=g["id"], map=(g.get("map") or {}).get("name"), n=int(e["actor"]["id"].split("-")[-1]),
                               t0=t, sides=dict(side), names=dict(names), players=players, ops=ops,
                               agent=dict(pagent), pname=dict(pname), team=dict(pteam), casts=[], ended=False)
                    for c in pending:
                        c["t"] = round(c.pop("w") - t, 2)
                        cur["casts"].append(c)
                    pending = []
                    out.append(cur)
                    continue
                if ty == "player-used-ability":
                    x = sup.get(e["id"])
                    ip = x.get("interpolated") if x and x["quality"] == "ok" else None
                    gp = ((e["actor"].get("state") or {}).get("game") or {}).get("position")
                    c = dict(w=t, p=e["actor"]["id"], a=e["target"]["id"],
                             pos=(ip["position"]["x"], ip["position"]["y"], ip["position"]["z"]) if ip else ((gp["x"], gp["y"], None) if gp else None),
                             view=(ip["view"]["x"], ip["view"]["y"], ip["view"]["z"]) if ip else None, precise=bool(ip))
                    if buying:
                        pending.append(c)
                    elif cur and not cur["ended"]:
                        c["t"] = round(c.pop("w") - cur["t0"], 2)
                        cur["casts"].append(c)
                elif ty == "game-ended-round" and cur:
                    cur["ended"] = True
    keep = [r for r in out if r["game"] not in rolled and r["game"] in valid]
    for r in keep:
        del r["ended"]
    return keep


def load_casts(refresh: bool = False, comp=None) -> list[dict]:
    """Every round of the competition's matches with usable rounds (VCT: 129), with its casts; cached outside
    the repo (about a minute to build)."""
    from parse import VCT, top_series
    comp = comp or VCT
    cache = OUT / "cache" / comp.casts_cache
    if cache.exists() and not refresh:
        return pickle.loads(cache.read_bytes())
    t = time.time()
    valid = collections.defaultdict(set)
    for g in read_csv(DATA / "meta" / "games.csv"):
        if g["session_valid"] == "True":
            valid[g["series_id"]].add(g["game_id"])
    files = sorted((comp.folder / s["file"] for s in top_series(comp)), key=lambda p: p.name)
    jobs = [(p.name.split("_")[1], str(p), valid[p.name.split("_")[1]], str(comp.folder)) for p in files]
    with Pool(6) as pool:
        rounds = [r for part in pool.map(parse_casts, jobs, chunksize=1) for r in part]
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(pickle.dumps(rounds))
    print(f"  casts     {len(files)} matches, {len(rounds)} rounds in {time.time() - t:.0f}s")
    return rounds


def extraction_totals(U: list[dict], use: dict) -> dict:
    cs = [c for r in U for c in r["casts"]]
    return {"rounds": len(U), "casts": len(cs), "buy": sum(c["t"] < 0 for c in cs), "exact": sum(c["precise"] for c in cs),
            "counted": sum(len(v) for v in use.values()),
            "habits": len({(x[4], x[5], *k) for k, v in use.items() for x in v}),
            "operator": sum(1 for r in U for p in r["ops"] if r["sides"].get(r["team"].get(p)) == "defender")}


# ── 2. uses: every counted cast, by map, ability and half ───────────────────────

def uses(U: list[dict], when) -> dict[tuple, list[tuple]]:
    """(map, ability, half) -> [(start, series, round, pos, player, agent, team, t)], in the order the matches
    started, then the order of play. The earliest cast wins a tie for the favourite spot."""
    use = collections.defaultdict(list)
    for r in U:
        if not r["map"]:
            continue
        for p in r["players"]:
            t = r["team"].get(p)
            s = r["sides"].get(t)
            if not s:
                continue
            for c in r["casts"]:
                if c["p"] == p and c["pos"] and c["a"] not in LEFT_OUT:
                    use[(r["map"], c["a"], s)].append((when(r["series"]), r["series"], (r["series"], r["game"], r["n"]), c["pos"], p, r["agent"].get(p), t, c["t"]))
    for v in use.values():
        v.sort(key=lambda x: (x[0], x[1]))  # stable
    return dict(use)


def habit(e: list[tuple]) -> tuple | None:
    """From earlier casts of one habit: (favourite spot, rounds at it, rounds used, matches), or None
    when there are fewer than 8 rounds or 2 matches. The favourite spot is the cast with the most
    rounds within 3 m of it; a tie goes to the earliest cast."""
    rounds = {x[2] for x in e}
    if len(rounds) < LEAST_ROUNDS or len({x[1] for x in e}) < LEAST_MATCHES:
        return None
    best, top = None, -1
    for x in e:
        k = len({y[2] for y in e if near(x[3], y[3])})
        if k > top:
            best, top = x, k
    return best[3], top, len(rounds), len({x[1] for x in e})


def others_at(V: list[tuple], player: str, w: str, ctr) -> tuple[int, int]:
    """Rounds by other players (one per round and player) before the night, and how many used the spot."""
    o: dict[tuple, bool] = {}
    for x in V:
        if x[4] != player and x[0] < w:
            k = (x[2], x[4])
            o[k] = o.get(k, False) or near(ctr, x[3])
    return sum(o.values()), len(o)


def shared(q: float, others: tuple[int, int]) -> bool:
    """What most players do there too: at least 15 other rounds known, and less than 25 points above them."""
    hit, of = others
    return of >= OTHERS_KNOWN and q - hit / of < SHARED_MARGIN


# ── 3. the forecast pairs: a habit as it stood the night before, then that night ────

def _pairs(item):
    (m, a, side), V = item
    g = collections.defaultdict(list)
    for x in V:
        g[(x[4], x[5])].append(x)
    out = []
    for (p, ag), v in g.items():
        for s in sorted({x[1] for x in v}):
            n = [x for x in v if x[1] == s]
            w = n[0][0]
            e = [x for x in v if x[0] < w]
            h = habit(e)
            if not h:
                continue
            ctr, hit, of, matches = h
            o = others_at(V, p, w, ctr)
            out.append(dict(m=m, a=a, side=side, p=p, ag=ag, s=s, w=w, team=n[0][6], e=hit, en=of, em=matches,
                            h=len({y[2] for y in n if near(ctr, y[3])}), n=len({y[2] for y in n}), o=o[0], on=o[1], ctr=ctr[:2]))
    return out


def forecast_pairs(use: dict) -> list[dict]:
    with Pool(6) as pool:
        return [x for part in pool.map(_pairs, sorted(use.items(), key=lambda kv: -len(kv[1])), chunksize=1) for x in part]


def own(x: dict) -> float:
    return x["e"] / x["en"]


def is_shared(x: dict) -> bool:
    return shared(own(x), (x["o"], x["on"]))


class Expect:
    """Expect for a night: by band, how often habits of that strength came back in matches before it."""
    def __init__(self, Z: list[dict], bands=BANDS, strength=own):
        self.Z = sorted(Z, key=lambda x: x["w"])
        self.bands, self.strength = bands, strength
        self.cache: dict[str, list[list[int]]] = {}

    def table(self, w: str) -> list[list[int]]:
        if w not in self.cache:
            t = [[0, 0] for _ in self.bands]
            for x in self.Z:
                if x["w"] >= w:
                    break
                b = t[band_of(self.strength(x), self.bands)]
                b[0] += x["h"]
                b[1] += x["n"]
            self.cache[w] = t
        return self.cache[w]

    def at(self, q: float, w: str) -> tuple[float | None, list[int]]:
        hit, of = self.table(w)[band_of(q, self.bands)]
        return (hit / of if of >= EXPECT_LEAST else None), [hit, of]


# ── 4. the pages: a team, a map and a night ──────────────────────────────────

class Book:
    """Everything a page needs to know about who played, with whom, on which map, and when."""
    def __init__(self, U: list[dict], use: dict, when):
        self.U, self.use, self.when = U, use, when
        self.line = collections.defaultdict(dict)    # team -> (start, series) -> players
        self.agent = collections.defaultdict(dict)   # (player, map) -> (start, series) -> Counter of agents
        self.played = collections.defaultdict(set)   # (team, map) -> {(start, series)}
        self.opp: dict[tuple, str] = {}              # (series, team) -> the other team
        self.rounds = collections.defaultdict(C)     # (team, series) -> rounds per player
        self.names: dict[str, str] = {}
        self.teams: dict[str, str] = {}
        for r in U:
            k = (when(r["series"]), r["series"])
            for p in r["players"]:
                t = r["team"].get(p)
                self.line[t].setdefault(k, set()).add(p)
                self.agent[(p, r["map"])].setdefault(k, C())[r["agent"].get(p)] += 1
                self.rounds[(t, r["series"])][p] += 1
            ts_ = list(r["sides"])
            for t in ts_:
                self.played[(t, r["map"])].add(k)
            if len(ts_) == 2:
                self.opp[(r["series"], ts_[0])], self.opp[(r["series"], ts_[1])] = ts_[1], ts_[0]
            self.names.update(r["pname"])
            self.teams.update({t: n.replace(" (1)", "") for t, n in r["names"].items()})
        self.by = collections.defaultdict(list)      # (map, ability, half, player, agent) -> casts
        for (m, a, sd), V in use.items():
            for x in V:
                self.by[(m, a, sd, x[4], x[5])].append(x)

    def last_lineup(self, t: str, w: str):
        return max((k for k in self.line[t] if k[0] < w), default=None)

    def last_agent(self, p: str, m: str, w: str) -> str | None:
        """The agent a player used the last time on this map before the night."""
        ks = [k for k in self.agent.get((p, m), {}) if k[0] < w]
        return self.agent[(p, m)][max(ks)].most_common(1)[0][0] if ks else None

    def nights(self, t: str, m: str) -> list[tuple[str, str]]:
        """The nights a page exists for: every match of the team on the map with 2 earlier matches there."""
        ks = sorted(self.played[(t, m)])
        return [k for k in ks if sum(j[0] < k[0] for j in ks) >= 2 and self.last_lineup(t, k[0])]

    def habits(self, t: str, m: str, w: str, s: str | None, expect: Expect) -> list[dict] | None:
        """Every habit of the team's last line-up on this map, as it stood the night before (each player
        only with the agent they used the last time here). s: the match to count it against, or None."""
        last = self.last_lineup(t, w)
        if not last or sum(k[0] < w for k in self.played[(t, m)]) < 2:
            return None
        out = []
        for (mm, a, sd, p, g), v in self.by.items():
            if mm != m or p not in self.line[t][last] or self.last_agent(p, m, w) != g:
                continue
            e = [x for x in v if x[0] < w]
            h = habit(e)
            if not h:
                continue
            ctr, hit, of, matches = h
            q = hit / of
            o = others_at(self.use[(m, a, sd)], p, w, ctr)
            x, frm = expect.at(q, w)
            n = [y for y in v if y[1] == s] if s else []
            out.append(dict(side=sd, p=p, ag=g, a=a, e=hit, en=of, em=matches, o=list(o), common=shared(q, o), q=q, x=x, frm=frm,
                            h=len({y[2] for y in n if near(ctr, y[3])}), n=len({y[2] for y in n}), ctr=ctr[:2]))
        out.sort(key=lambda f: (f["side"] != "defender", -f["q"], -f["en"]))
        return out

    def likely_five(self, t: str, m: str, w: str) -> list[tuple[str, str | None]]:
        """The last line-up (the five with most rounds if six played), each with the agent used the last time
        on this map: '?' when two would share it (the older one stays open), None when never seen here."""
        last = self.last_lineup(t, w)
        five = sorted(self.line[t][last], key=lambda p: (-self.rounds[(t, last[1])][p], self.names.get(p, p)))[:5]
        seen = {}
        for p in five:
            ks = [k for k in self.agent.get((p, m), {}) if k[0] < w]
            if ks:
                seen[p] = (max(ks), self.agent[(p, m)][max(ks)].most_common(1)[0][0])
        best = {}
        for p, (k, a) in seen.items():
            if a not in best or (k, self.names.get(p, p)) > (best[a][0], self.names.get(best[a][1], best[a][1])):
                best[a] = (k, p)
        named = {p: a for a, (k, p) in best.items()}
        return [(p, named.get(p, "?" if p in seen else None)) for p in sorted(five, key=lambda p: self.names.get(p, p).lower())]


def shown(habits: list[dict]) -> list[dict]:
    """The findings on a page: per half, not shared, 40% or more, at most five, strongest first."""
    return [f for d in ("defender", "attacker") for f in [f for f in habits if f["side"] == d and not f["common"] and f["q"] >= SHOWN][:PER_HALF]]


def left_out(habits: list[dict]) -> dict:
    halves = ("defender", "attacker")
    return {"weaker": [sum(f["side"] == d and not f["common"] and f["q"] < SHOWN for f in habits) for d in halves],
            "shared": [sum(f["side"] == d and f["common"] and f["q"] >= SHOWN for f in habits) for d in halves],
            "overFive": [max(0, sum(f["side"] == d and not f["common"] and f["q"] >= SHOWN for f in habits) - PER_HALF) for d in halves]}


# ── 5. the Operator on defence ───────────────────────────────────────────────

def operator_rows(U: list[dict], rounds: list, when, map_meta, Regions, position_at, dead_by) -> list[dict]:
    """One row per defence round and team: who held an Operator at barrier drop (p None when nobody did),
    and where each holder stood in the first 20 s and from 20 to 40 s: the middle of the half-second samples
    while alive (10 or more), with the most common side and callout."""
    by = {(r.series, r.game, r.number): r for r in rounds}
    regs: dict[str, object] = {}
    H = []
    for u in U:
        r = by.get((u["series"], u["game"], u["n"]))
        if r is None or not u["map"]:
            continue
        if u["map"] not in regs:
            try:
                regs[u["map"]] = Regions(map_meta(u["map"]))
            except StopIteration:
                regs[u["map"]] = None
        reg = regs[u["map"]]
        if not reg:
            continue
        for t, s in u["sides"].items():
            if s != "defender":
                continue
            ops = [p for p in u["players"] if u["team"].get(p) == t and p in u["ops"]]
            base = dict(t=t, m=u["map"], s=u["series"], w=when(u["series"]), n=u["n"])
            if not ops:
                H.append({**base, "p": None})
                continue
            for p in ops:
                row = {**base, "p": p, "agent": u["agent"].get(p)}
                for k, (a, b) in enumerate(((0, 20), (20, 40))):
                    sides, spots, xs = C(), C(), []
                    for i in range(int(2 * (b - a))):
                        q = a + 0.5 * i
                        if dead_by(r, p, q):
                            break
                        z = position_at(r.tracks.get(p, []), q)
                        if z:
                            c = reg.of(z[1], z[2])
                            sides[c[0]] += 1
                            spots[" ".join(c)] += 1
                            xs.append((z[1], z[2]))
                    ok = len(xs) >= 10
                    row[f"side{k}"] = sides.most_common(1)[0][0] if ok else None
                    row[f"spot{k}"] = spots.most_common(1)[0][0] if ok else None
                    row[f"at{k}"] = xs[len(xs) // 2] if ok else None
                H.append(row)
    return H


def usual_holder(e: list[dict]) -> tuple[str, int]:
    """Whoever held the Operator most; a tie goes to whoever had it last."""
    n = C(h["p"] for h in e)
    last = {h["p"]: (h["w"], h["s"], i) for i, h in enumerate(e)}
    return max(n.items(), key=lambda x: (x[1], last[x[0]]))


def operator_pairs(H: list[dict]) -> list[tuple]:
    """For every team and match: the usual holder over its last 3 matches (any map), then that match.
    (start, share before, held by them, Operator holds in the match)."""
    out = []
    for t in sorted({h["t"] for h in H}):
        ms = sorted({(h["w"], h["s"]) for h in H if h["t"] == t})
        for i, (w, s) in enumerate(ms):
            prev = set(ms[max(0, i - OP_LAST):i])
            e = [h for h in H if h["t"] == t and h["p"] and (h["w"], h["s"]) in prev]
            z = [h for h in H if h["t"] == t and h["p"] and h["s"] == s]
            if len(e) < LEAST_ROUNDS or len({h["s"] for h in e}) < LEAST_MATCHES or not z:
                continue
            top, c = usual_holder(e)
            out.append((w, c / len(e), sum(h["p"] == top for h in z), len(z)))
    return out


def operator_expect(OW: list[tuple], q: float, w: str) -> tuple[float | None, list[int]]:
    i = band_of(q, OP_BANDS)
    a, b = OP_BANDS[i]
    hit = sum(x[2] for x in OW if x[0] < w and a <= x[1] < b)
    of = sum(x[3] for x in OW if x[0] < w and a <= x[1] < b)
    return (hit / of if of >= EXPECT_LEAST else None), [hit, of]


def operator_of_page(H: list[dict], OW: list[tuple], t: str, m: str, w: str, s: str | None) -> dict | None:
    """The Operator row: the usual holder over the team's last 3 matches before the night, any map."""
    ms = sorted({(h["w"], h["s"]) for h in H if h["t"] == t and h["w"] < w})[-OP_LAST:]
    e = [h for h in H if h["t"] == t and h["p"] and h["w"] < w and (h["w"], h["s"]) in ms]
    if len(e) < LEAST_ROUNDS or len({h["s"] for h in e}) < LEAST_MATCHES:
        return None
    top, c = usual_holder(e)
    al = [h for h in H if h["t"] == t and (h["w"], h["s"]) in ms]
    z = [h for h in H if h["t"] == t and h["p"] and h["s"] == s and h["m"] == m] if s else []
    x, frm = operator_expect(OW, c / len(e), w)
    return dict(p=top, c=c, n=len(e), rounds=len({(h["s"], h["m"], h["n"]) for h in al}), withOne=len({(h["s"], h["m"], h["n"]) for h in e}),
                x=x, frm=frm, back=sum(h["p"] == top for h in z), nn=len(z),
                matchRounds=len({h["n"] for h in H if h["t"] == t and h["s"] == s and h["m"] == m}) if s else 0)


# ── 6. what repeats from one match to the next ───────────────────────────────

def favourite(values: list):
    """The most common value; a tie goes to the first in text order."""
    return sorted(C(values).items(), key=lambda t: (-t[1], str(t[0])))[0]


def repeat_test(V: list[tuple], others: int = 30, least: int = LEAST_ROUNDS) -> list[tuple]:
    """V: (whose habit, pool, value, start, series, who). For every habit and match: name the favourite from
    earlier matches (8+ rounds, 2+ matches), count it in that match, and do the same with the favourite of
    everyone else in the pool (when 30 or more of their earlier rounds are known)."""
    g, pool = collections.defaultdict(list), collections.defaultdict(list)
    for v in V:
        g[v[0]].append(v)
        pool[v[1]].append(v)
    rows = []
    for k, v in g.items():
        for s in sorted({x[4] for x in v}):
            z = [x for x in v if x[4] == s]
            w = z[0][3]
            e = [x for x in v if x[3] < w]
            if len(e) < least or len({x[4] for x in e}) < LEAST_MATCHES:
                continue
            top, c = favourite([x[2] for x in e])
            o = [x[2] for x in pool[z[0][1]] if x[5] != z[0][5] and x[3] < w]
            ot = favourite(o)[0] if len(o) >= others else None
            rows.append((c, len(e), sum(x[2] == top for x in z), len(z), None if ot is None else sum(x[2] == ot for x in z), s))
    return rows


def repeat_row(group: str, rows: list[tuple]) -> dict:
    n = sum(x[3] for x in rows)
    k = [x for x in rows if x[4] is not None]
    return {"group": group, "before": round(sum(x[3] * x[0] / x[1] for x in rows) / n, 3), "nextMatch": [sum(x[2] for x in rows), n],
            "everyoneElsesFavourite": [sum(x[4] for x in k), sum(x[3] for x in k)], "pairs": len(rows), "matches": len({x[5] for x in rows})}


def plant_spot_rows(rounds: list, when, reg) -> list[tuple]:
    """The spot a team plants each site from, within 2 m; the earliest plant wins a tie."""
    r2 = lambda p, q: (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < 200 ** 2
    P = collections.defaultdict(list)
    for i, x in enumerate(rounds):
        if x.plant and x.plant["at"] and reg(x.map):
            P[(x.map, reg(x.map).site(x.plant["at"]))].append((when(x.series), x.series, i, x.plant["at"], x.plant["team"]))
    rows = []
    for V in P.values():
        V.sort(key=lambda v: v[:3])
        for t in {x[4] for x in V}:
            v = [x for x in V if x[4] == t]
            for s in sorted({x[1] for x in v}):
                w = when(s)
                e = [x[3] for x in v if x[0] < w]
                z = [x[3] for x in v if x[1] == s]
                o = [x[3] for x in V if x[4] != t and x[0] < w]
                if len(e) < LEAST_ROUNDS or len({x[1] for x in v if x[0] < w}) < LEAST_MATCHES:
                    continue
                c = max(e, key=lambda x: sum(r2(x, y) for y in e))
                oc = max(o, key=lambda x: sum(r2(x, y) for y in o)) if len(o) >= 30 else None
                rows.append((sum(r2(c, y) for y in e), len(e), sum(r2(c, y) for y in z), len(z), sum(r2(oc, y) for y in z) if oc else None, s))
    return rows


def setup_rows(rounds: list, when, reg, choose_stop, attackers_at) -> tuple[list[tuple], list[tuple]]:
    """How many defenders, and how many attackers, stand on A, B, C and mid at 1:20 (the drill's own stop)."""
    count = lambda ps: tuple(C(p["super"] if p["super"] in ("A", "B", "C", "Mid") else "back" for p in ps).get(k, 0) for k in ("A", "B", "C", "Mid"))
    dfd, atk = [], []
    for r in rounds:
        if not r.map or not reg(r.map):
            continue
        d = [t for t, s in r.sides.items() if s == "defender"]
        a = [t for t, s in r.sides.items() if s == "attacker"]
        if len(d) != 1 or len(a) != 1:
            continue
        d, a = d[0], a[0]
        T = choose_stop(r, a, 20, (16, 28))
        if T is None:
            continue
        D = attackers_at(r, d, T, reg(r.map))
        A = attackers_at(r, a, T, reg(r.map))
        if len(D) == 5:
            dfd.append(((d, r.map), r.map, count(D), when(r.series), r.series, d))
        if len(A) == 5:
            atk.append(((a, r.map), r.map, count(A), when(r.series), r.series, a))
    return dfd, atk


def agent_repeats(U: list[dict], when) -> dict:
    """The agent a player used the last time on this map, then the next match; against everyone else's favourite."""
    ag = collections.defaultdict(dict)
    for r in U:
        if r["map"]:
            for p in r["players"]:
                ag[(p, r["map"])].setdefault((when(r["series"]), r["series"]), C())[r["agent"].get(p)] += 1
    allp = collections.defaultdict(list)
    for (p, m), v in ag.items():
        for k, c in v.items():
            allp[m].append((k[0], p, c.most_common(1)[0][0]))
    a = n = b = 0
    for (p, m), v in ag.items():
        ks = sorted(v)
        for i in range(1, len(ks)):
            me = v[ks[i]].most_common(1)[0][0]
            o = [x[2] for x in allp[m] if x[1] != p and x[0] < ks[i][0]]
            n += 1
            a += me == v[ks[i - 1]].most_common(1)[0][0]
            b += bool(o) and me == favourite(o)[0]
    return {"group": "players", "nextMatch": [a, n], "everyoneElsesFavourite": [b, n]}


def _spot_counts(o: list[tuple]):
    """Bucket other players' casts by 3 m cells, so 'how many of them are within 3 m' is quick and exact."""
    cells = collections.defaultdict(list)
    for x in o:
        cells[(int(x[3][0] // NEAR), int(x[3][1] // NEAR))].append(x)

    def count(c):
        i, j = int(c[0] // NEAR), int(c[1] // NEAR)
        return len({(y[2], y[4]) for di in (-1, 0, 1) for dj in (-1, 0, 1) for y in cells.get((i + di, j + dj), ()) if near(c, y[3])})
    return count


def _baseline(item):
    """Everyone else's favourite spot for the same ability, map and half, counted on the player's next match.
    A big pile of casts is thinned evenly to about 400 candidates."""
    k, V = item
    out = {}
    byp = collections.defaultdict(list)
    for x in V:
        byp[(x[4], x[5])].append(x)
    for (p, ag), v in byp.items():
        for s in sorted({x[1] for x in v}):
            n = [x for x in v if x[1] == s]
            w = n[0][0]
            e = [x for x in v if x[0] < w]
            if len({x[2] for x in e}) < LEAST_ROUNDS or len({x[1] for x in e}) < LEAST_MATCHES:
                continue
            o = [x for x in V if x[4] != p and x[0] < w]
            if len({(x[2], x[4]) for x in o}) < OTHERS_KNOWN:
                continue
            count = _spot_counts(o)
            best, top = None, -1
            for c in o[::max(1, len(o) // 400)]:
                q = count(c[3])
                if q > top:
                    best, top = c, q
            out[(k, p, ag, s)] = (len({y[2] for y in n if near(best[3], y[3])}), len({y[2] for y in n}))
    return out


def baseline(use: dict) -> dict:
    with Pool(6) as pool:
        return {k: v for part in pool.map(_baseline, sorted(use.items(), key=lambda kv: -len(kv[1])), chunksize=1) for k, v in part.items()}


def team_style(R, when) -> dict:
    """Does a team's tempo carry over? One pair is a team and a match. x: the team's average seconds to the
    plant in earlier matches (8+ plants, 2+ matches) minus every other team's average before that match (30+
    plants); y: the same for the match itself, minus the same average. Any map, weighted by the match's plants.
    The carried-over seconds are the slope times the spread of teams before (the reference's num())."""
    V = [(r.plant["team"], r.plant["t"], when(r.series), r.series) for r in R if r.plant and r.map]
    by = collections.defaultdict(list)
    for v in V:
        by[v[0]].append(v)
    xs = []
    for team, vs in by.items():
        for s in sorted({v[3] for v in vs}):
            z = [v for v in vs if v[3] == s]
            w = z[0][2]
            e = [v for v in vs if v[2] < w]
            o = [v[1] for v in V if v[0] != team and v[2] < w]
            if len(e) < 8 or len({v[3] for v in e}) < 2 or len(o) < 30:
                continue
            m = sum(o) / len(o)
            xs.append((sum(v[1] for v in e) / len(e) - m, sum(v[1] for v in z) / len(z) - m, len(z)))
    W = sum(w for *_, w in xs)
    mx = sum(a * w for a, _, w in xs) / W
    my = sum(b * w for _, b, w in xs) / W
    sxx = sum(w * (a - mx) ** 2 for a, _, w in xs)
    sxy = sum(w * (a - mx) * (b - my) for a, b, w in xs)
    syy = sum(w * (b - my) ** 2 for _, b, w in xs)
    slope, spread = sxy / sxx, math.sqrt(sxx / W)
    return {"slope": round(slope, 2), "correlation": round(sxy / math.sqrt(sxx * syy), 2), "spread": round(spread, 3),
            "carried": round(slope * spread, 1), "pairs": len(xs)}


def honesty(findings: list[dict]) -> dict:
    """Was Expect honest? Over findings used that night with an Expect: what it said, what came back,
    and what the plain percentage said."""
    k = [x for x in findings if x["n"] and x["x"] is not None]
    return {"findings": len(findings), "notUsed": sum(not x["n"] for x in findings), "scored": len(k), "rounds": sum(x["n"] for x in k),
            "said": round(sum(x["x"] * x["n"] for x in k)), "cameBack": sum(x["h"] for x in k), "plain": round(sum(x["q"] * x["n"] for x in k)),
            "miss": round(100 * sum(abs(x["x"] - x["h"] / x["n"]) for x in k) / len(k), 1) if k else None}


# ── everything, in one pass ──────────────────────────────────────────────────

class Scout:
    """The whole scouting computation. Casts are cached; the rest takes about half a minute."""
    def __init__(self, rounds: list | None = None, comp=None):
        import build as B
        from parse import VCT, load_top_rounds
        self.comp = comp or VCT
        self.series = {s["series_id"]: s for s in read_csv(DATA / "val" / "series.csv")}
        self.when = lambda s: self.series[s]["scheduled_start"]
        self.U = load_casts(comp=self.comp)
        self.use = uses(self.U, self.when)
        self.pairs = forecast_pairs(self.use)
        self.Z = [x for x in self.pairs if not is_shared(x)]
        self.expect = Expect(self.Z)
        self.book = Book(self.U, self.use, self.when)
        self.rounds = rounds if rounds is not None else load_top_rounds(comp=self.comp)
        self._regs: dict[str, object] = {}
        self.H = operator_rows(self.U, self.rounds, self.when, B.map_meta, B.Regions, B.position_at, B.dead_by)
        self.OW = operator_pairs(self.H)
        self.B = B

    def reg(self, m: str):
        if m not in self._regs:
            try:
                self._regs[m] = self.B.Regions(self.B.map_meta(m))
            except StopIteration:
                self._regs[m] = None
        return self._regs[m]

    def pages(self):
        """(team, map, start, series, habits) for every night with 2 earlier matches on the map."""
        for (t, m) in sorted(self.book.played, key=lambda k: (self.book.teams[k[0]], k[1] or "")):
            for w, s in self.book.nights(t, m):
                pg = self.book.habits(t, m, w, s, self.expect)
                if pg is not None:
                    yield t, m, w, s, pg

    def repeats(self) -> dict:
        """The table 'Players repeat. Plans don't.', computed."""
        R, reg, when = self.rounds, self.reg, self.when
        BL = baseline(self.use)
        out = {"agent": agent_repeats(self.U, when)}
        OW = self.OW
        out["operator"] = {"group": "players", "before": round(sum(x[1] * x[3] for x in OW) / sum(x[3] for x in OW), 3),
                           "nextMatch": [sum(x[2] for x in OW), sum(x[3] for x in OW)]}
        for i, (a, b) in enumerate(BANDS):
            z = [x for x in self.Z if a <= own(x) < b]
            k = [q for q in (BL.get(((x["m"], x["a"], x["side"]), x["p"], x["ag"], x["s"])) for x in z) if q]
            out[f"spot{i}"] = {"group": "players", "band": [a, min(b, 1)], "before": round(sum(x["n"] * own(x) for x in z) / sum(x["n"] for x in z), 3),
                               "nextMatch": [sum(x["h"] for x in z), sum(x["n"] for x in z)],
                               "everyoneElsesFavourite": [sum(q[0] for q in k), sum(q[1] for q in k)]}
        out["site"] = repeat_row("plans", repeat_test([((r.plant["team"], r.map), r.map, reg(r.map).site(r.plant["at"]), when(r.series), r.series, r.plant["team"])
                                                       for r in R if r.plant and r.plant["at"] and reg(r.map)]))
        out["spike"] = repeat_row("plans", plant_spot_rows(R, when, reg))
        out["style"] = team_style(R, when)
        out["matches"] = len({r.series for r in R})
        dfd, atk = setup_rows(R, when, reg, self.B.choose_stop, self.B.attackers_at)
        out["defenders"] = repeat_row("plans", repeat_test(dfd))
        out["attackers"] = repeat_row("plans", repeat_test(atk))
        O = [h for h in self.H if h["p"]]
        for f in ("side0", "spot0", "side1", "spot1"):
            out[f"operator-{f}"] = repeat_row("plans", repeat_test([((h["p"], h["m"]), h["m"], h[f], h["w"], h["s"], h["p"]) for h in O if h[f]], others=15))
        return out


# ── 7. the files the app reads ───────────────────────────────────────────────

OFFICIAL = {"zero-point": "Zero/point", "frag-ment": "FRAG/ment", "flash-drive": "Flash/drive", "kay/o": "KAY/O", "null-cmd": "NULL/cmd"}


def official(a: str) -> str:
    """The ability's name as the game writes it: toxic-screen -> Toxic Screen."""
    return OFFICIAL.get(a) or " ".join(w[:1].upper() + w[1:] for w in a.split("-"))


def short_team(name: str) -> str:
    return name.replace(" (1)", "").replace(" Esports", "").replace(" eSports", "")


def team_slug(name: str) -> str:
    import build as B
    return B.slug(short_team(name))


class Writer:
    """One JSON per page, an index for the pickers, and the table 'Players repeat. Plans don't.'"""
    def __init__(self, sc: Scout):
        self.sc, self.bk, self.B = sc, sc.book, sc.B
        self.frames: dict[str, object] = {}
        self.local = lambda s: self.B.local_day(sc.when(s), sc.series[s]["event"])

    def frame(self, m: str):
        if m not in self.frames:
            self.frames[m] = self.B.Frame(self.B.map_meta(m))
        return self.frames[m]

    def xy(self, m: str, p) -> list[float]:
        u, v = self.frame(m)(p[0], p[1])
        return [round(u, 5), round(v, 5)]

    def place(self, m: str, p) -> str:
        return " ".join(self.sc.reg(m).of(p[0], p[1]))

    def team(self, t: str) -> dict:
        n = short_team(self.bk.teams[t])
        # a name of only symbols ("^-^", in Game Changers) has no letters for a link: its id stands in
        return {"id": t, "name": n, "slug": self.B.slug(n) or f"team-{t}", "full": self.B.display_team(self.bk.teams[t])}

    def opponent(self, s: str, t: str) -> str:
        o = self.bk.opp.get((s, t))
        return short_team(self.bk.teams[o]) if o else "?"

    def finding(self, t: str, m: str, w: str, s: str | None, f: dict) -> dict:
        """One finding with everything the table and the strip draw: every round the player used the
        ability on this map with this agent, before the night (and in it, if it was played)."""
        U, p, ctr = self.sc.U, f["p"], f["ctr"]
        rows, was = [], {}  # was: the player's team in each match (another team, if they changed)
        for r in U:
            if r["map"] != m or p not in r["players"] or r["agent"].get(p) != f["ag"]:
                continue
            if r["sides"].get(r["team"].get(p)) != f["side"] or not (self.sc.when(r["series"]) < w or r["series"] == s):
                continue
            cs = [c for c in r["casts"] if c["p"] == p and c["a"] == f["a"] and c["pos"]]
            if cs:
                c = min(cs, key=lambda c: (not near(ctr, c["pos"]), c["t"]))  # the cast at the favourite spot, else the first
                rows.append((self.sc.when(r["series"]), r["series"], r["n"], c, near(ctr, c["pos"]), r["series"] == s))
                was[r["series"]] = r["team"].get(p)
        rows.sort(key=lambda z: z[:3])
        stacks = [dict(c=ctr, before=0, after=0, main=True)]
        for *_, c, hit, now in rows:
            k = next((k for k in stacks if near(k["c"], c["pos"])), None)
            if not k:
                k = dict(c=c["pos"][:2], before=0, after=0, main=False)
                stacks.append(k)
            k["after" if now else "before"] += 1
        # the direction they faced at the favourite spot: the average, wide enough for 80% of the casts
        ang = [math.atan2(c["view"][1], c["view"][0]) for *_, c, hit, now in rows if hit and not now and c["view"]]
        aim = spread = None
        if ang:
            mean = math.atan2(sum(map(math.sin, ang)), sum(map(math.cos, ang)))
            dev = sorted(abs(math.atan2(math.sin(q - mean), math.cos(q - mean))) for q in ang)
            a0, a1 = self.frame(m)(*ctr), self.frame(m)(ctr[0] + 1000 * math.cos(mean), ctr[1] + 1000 * math.sin(mean))
            d = math.hypot(a1[0] - a0[0], a1[1] - a0[1])
            aim, spread = [round((a1[0] - a0[0]) / d, 4), round((a1[1] - a0[1]) / d, 4)], round(math.degrees(dev[int(0.8 * len(dev))]))
        at = [z[3]["t"] for z in rows if z[4] and not z[5]]
        by = []
        for ser in dict.fromkeys(z[1] for z in rows):
            v = [z for z in rows if z[1] == ser]
            e = dict(series=ser, date=self.local(ser), opp=self.opponent(ser, was[ser]))
            then = short_team(self.bk.teams[was[ser]])
            if then != short_team(self.bk.teams[t]):  # with another team then (by name: one team can have two ids)
                e["with"] = then
            by.append(dict(e, rounds=[z[4] for z in v], match=ser == s))
        band = band_of(f["q"])
        return dict(side=f["side"], player=self.bk.names[p], agent=f["ag"], ability=f["a"], official=official(f["a"]), place=self.place(m, ctr),
                    before=[f["e"], f["en"]], matches=f["em"], others=f["o"], expect=None if f["x"] is None else round(f["x"], 4), expectFrom=f["frm"],
                    band=[BANDS[band][0], min(BANDS[band][1], 1)], then=[f["h"], f["n"]] if s else None,
                    buy=[sum(q < 0 for q in at), len(at)], median=sorted(at)[len(at) // 2] if at else None,
                    at=self.xy(m, ctr), aim=aim, spread=spread,
                    stacks=[dict(at=self.xy(m, k["c"]), before=k["before"], after=k["after"], main=k["main"], place=self.place(m, k["c"])) for k in stacks],
                    by=by)

    def operator(self, t: str, m: str, w: str, s: str | None) -> dict | None:
        o = operator_of_page(self.sc.H, self.sc.OW, t, m, w, s)
        if not o:
            return None
        mine = [h for h in self.sc.H if h["p"] == o["p"] and h["m"] == m and (h["w"] < w or h["s"] == s)]
        return dict(player=self.bk.names[o["p"]], before=[o["c"], o["n"]], withOne=[o["withOne"], o["rounds"]],
                    expect=None if o["x"] is None else round(o["x"], 4), expectFrom=o["frm"], then=[o["back"], o["nn"]] if s else None,
                    matchRounds=o["matchRounds"],
                    spots=[[dict(at=self.xy(m, h[f"at{k}"]), side=h[f"side{k}"], place=h[f"spot{k}"], match=h["s"] == s) for h in mine if h[f"at{k}"]] for k in (0, 1)])

    def played(self, t: str, m: str, s: str) -> list[dict]:
        """Who really played that night on this map, and what (the five with most rounds if six played)."""
        rs = [r for r in self.sc.U if r["series"] == s and r["map"] == m]
        n = C(p for r in rs for p in r["players"] if r["team"].get(p) == t)
        five = sorted(n, key=lambda p: (-n[p], self.bk.names[p]))[:5]
        return [dict(player=self.bk.names[p], agent=C(r["agent"].get(p) for r in rs if p in r["players"]).most_common(1)[0][0])
                for p in sorted(five, key=lambda p: self.bk.names[p].lower())]

    def page(self, t: str, m: str, w: str, s: str | None, habits: list[dict]) -> dict:
        f = shown(habits)
        ks = sorted(k for k in self.bk.played[(t, m)] if k[0] < w)
        return dict(team=self.team(t), map=m, series=s, date=self.local(s) if s else None, opponent=self.opponent(s, t) if s else None,
                    earlier=[dict(series=k[1], date=self.local(k[1]), opp=self.opponent(k[1], t)) for k in ks],
                    five=[dict(player=self.bk.names[p], agent=a) for p, a in self.bk.likely_five(t, m, w)],
                    played=self.played(t, m, s) if s else None,
                    findings=[self.finding(t, m, w, s, x) for x in f], operator=self.operator(t, m, w, s),
                    leftOut={k: v for k, v in left_out(habits).items() if k != "overFive"})

    def write(self, out: Path) -> dict:
        d = out / "scout"
        d.mkdir(parents=True, exist_ok=True)
        for old in d.glob("*.json"):
            old.unlink()
        index: dict[str, dict] = {}
        pages = []
        for t, m, w, s, hb in self.sc.pages():
            pg = self.page(t, m, w, s, hb)
            pages.append((t, m, w, s, hb))
            (d / f"{pg['team']['slug']}.{m}.{s}.json").write_text(json.dumps(pg, ensure_ascii=False, separators=(",", ":")))
            e = index.setdefault(pg["team"]["slug"], {**pg["team"], "maps": {}})
            e["maps"].setdefault(m, []).append(dict(series=s, date=pg["date"], opp=pg["opponent"], findings=len(pg["findings"])))
        last = max(self.local(s) for s in {r["series"] for r in self.sc.U})
        for (t, m) in self.bk.played:
            hb = self.bk.habits(t, m, "9999", None, self.sc.expect)
            if hb is None:
                continue
            pg = self.page(t, m, "9999", None, hb)
            pg["upTo"] = last
            (d / f"{pg['team']['slug']}.{m}.all.json").write_text(json.dumps(pg, ensure_ascii=False, separators=(",", ":")))
            index.setdefault(pg["team"]["slug"], {**pg["team"], "maps": {}})["maps"].setdefault(m, [])
        C9 = next(t for t, n in self.bk.teams.items() if n == self.sc.comp.focus)
        hon = honesty([x for p in pages for x in shown(p[4])])
        teams = sorted(index.values(), key=lambda e: (e["id"] != C9, e["name"].lower()))
        for e in teams:
            e["maps"] = dict(sorted(e["maps"].items()))
        summary = dict(teams=teams, focus=C9, upTo=last, pages=len(pages), honesty=hon,
                       opponentsOf=dict(honesty([x for p in pages if self.bk.opp.get((p[3], p[0])) == C9 for x in shown(p[4])])),
                       operatorSpot=self.sc.repeats_cache["operator-spot0"]["nextMatch"] if hasattr(self.sc, "repeats_cache") else None)
        (out / "scout.json").write_text(json.dumps(summary, ensure_ascii=False, separators=(",", ":")))
        return summary


def write_all(out: Path, rounds: list | None = None, comp=None) -> None:
    t = time.time()
    out.mkdir(parents=True, exist_ok=True)
    sc = Scout(rounds, comp)
    sc.repeats_cache = rep = sc.repeats()
    (out / "repeats.json").write_text(json.dumps(rep, ensure_ascii=False, separators=(",", ":")))
    s = Writer(sc).write(out)
    print(f"  scout     {s['pages']} pages, Expect said {s['honesty']['said']}, came back {s['honesty']['cameBack']} ({time.time() - t:.0f}s)")


def write_gc(out: Path):
    """The second competition, Game Changers NA: the same scouting, from its own matches only, into derived/gc/."""
    import build as B
    from parse import GC, load_top_rounds
    if not (GC.folder / "val").is_dir():
        print(f"  gc        no Game Changers data at {GC.folder} (PRESNAP_GC_DATA_DIR); left out")
        return None
    rounds = load_top_rounds(comp=GC)
    B.fix_names(rounds)
    write_all(out / GC.out, rounds, GC)
    return rounds, GC.folder


if __name__ == "__main__":
    if sys.argv[1:] == ["gc"]:
        write_gc(OUT / "derived")
    else:
        write_all(OUT / "derived")
