"""One fixed spot per map and site for the site letter.

A player answers by site letter, so the letter has to mean the same place in every
round, step and page. The spot starts from the middle of that site's real plants (the
plant with the least total distance to the others), not from the site callout, which on
Sunset B is off the floor. Within 0.13 map widths of it, the spot must sit on its own
side (its nearest callout belongs to that site), and it is scored for: the whole letter
on floor at desktop and phone sizes, few plants under it (a chip's radius is 0.018), few
plants straight below it on screen (chip stacks rise up the screen there), and staying
close. The floor mask is the same one the app draws (slab.ts: close, then drop islands).
"""
from __future__ import annotations

import base64
import math

SEARCH = 0.13            # how far the letter may move from the middle plant, in map widths
STEP = 0.004
SMALL, LARGE = 0.07, 0.087  # letter height in map widths: desktop, phone
CHIP = 0.018             # a chip's radius in map widths


def floor_mask(grid: dict) -> tuple[int, bytearray]:
    """The walkable floor as the app draws it: presence, closed, islands dropped."""
    n = grid["n"]
    on = bytearray(1 if v > 0 else 0 for v in base64.b64decode(grid["data"]))

    def disc(r: int) -> list[tuple[int, int]]:
        return [(di, dj) for dj in range(-r, r + 1) for di in range(-r, r + 1) if di * di + dj * dj <= r * r]

    def morph(src: bytearray, r: int, dilate: bool) -> bytearray:
        offs = disc(r)
        dst = bytearray(n * n)
        for j in range(n):
            for i in range(n):
                hit = not dilate
                for di, dj in offs:
                    a, b = i + di, j + dj
                    v = src[b * n + a] if 0 <= a < n and 0 <= b < n else 0
                    if dilate and v:
                        hit = True
                        break
                    if not dilate and not v:
                        hit = False
                        break
                dst[j * n + i] = 1 if hit else 0
        return dst

    r2 = round(2 * n / 192)
    r1 = max(1, round(n / 192))
    closed = morph(morph(morph(morph(on, r2, True), r2, False), r1, False), r1, True)
    seen = bytearray(n * n)
    keep = bytearray(n * n)
    least = 24 * (n / 192) ** 2
    for k in range(n * n):
        if not closed[k] or seen[k]:
            continue
        stack, comp = [k], []
        seen[k] = 1
        while stack:
            c = stack.pop()
            comp.append(c)
            i, j = c % n, c // n
            for a, b in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
                if 0 <= a < n and 0 <= b < n:
                    q = b * n + a
                    if closed[q] and not seen[q]:
                        seen[q] = 1
                        stack.append(q)
        if len(comp) >= least:
            for c in comp:
                keep[c] = 1
    return n, keep


def letter_spots(mapdata: dict, plants: list[tuple[str, float, float]]) -> dict[str, tuple[float, float]]:
    """{site: (x, y)} for every site on the map. `plants` holds (site, x, y) in map units."""
    n, keep = floor_mask(mapdata["fine"])

    def floor(x: float, y: float) -> bool:
        i, j = math.floor(x * n), math.floor(y * n)
        return 0 <= i < n and 0 <= j < n and keep[j * n + i] == 1

    every = mapdata["sites"] + mapdata["callouts"]

    def side(x: float, y: float) -> str:
        return min(every, key=lambda c: (c["at"][0] - x) ** 2 + (c["at"][1] - y) ** 2)["super"]

    def cover(cx: float, cy: float, size: float) -> float:
        hw, hh = size * 0.36, size * 0.5
        return sum(floor(cx + a / 4 * hw, cy + b / 4 * hh) for a in range(-4, 5) for b in range(-4, 5)) / 81

    out = {}
    for s in mapdata["sites"]:
        name = s["super"]
        P = [(x, y) for q, x, y in plants if q == name]
        if not P:
            out[name] = tuple(s["at"])
            continue
        mid = min(P, key=lambda p: sum(math.hypot(o[0] - p[0], o[1] - p[1]) for o in P))
        np_ = len(P)

        def under(cx: float, cy: float, size: float) -> float:
            w, h = size * 0.36 + CHIP, size * 0.5 + CHIP * 0.8
            return sum(1 for x, y in P if abs(x - cx) < w and abs(y - cy) < h) / np_

        best = None
        steps = round(2 * SEARCH / STEP)
        for kj in range(steps + 1):
            y = mid[1] - SEARCH + kj * STEP
            for ki in range(steps + 1):
                x = mid[0] - SEARCH + ki * STEP
                r = math.hypot(x - mid[0], y - mid[1])
                if r > SEARCH:
                    continue
                a, b = cover(x, y, SMALL), cover(x, y, LARGE)
                if best and 6 * a + 6 * b - 8 * r <= best[0]:
                    continue  # can't beat the best even with no plants near it
                if side(x, y) != name:
                    continue
                u, v = under(x, y, SMALL), under(x, y, LARGE)
                w = sum(1 for px, py in P if abs(px - x) < SMALL * 0.36 + 0.02 and 0 < py - y < 0.22) / np_
                score = -3 * w + 6 * a + 6 * b - 6 * u - 1.5 * v - 8 * r
                if best is None or score > best[0]:
                    best = (score, x, y)
        out[name] = (round(best[1], 3), round(best[2], 3))
    return out
