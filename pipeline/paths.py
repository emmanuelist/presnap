"""Where data is read from and written to. Both live OUTSIDE this repo.

STL_DATA_DIR          the GRID starter data (read only)
PRESNAP_GC_DATA_DIR   the Game Changers NA matches, same layout (read only; optional)
PRESNAP_OUT_DIR       everything derived from them: drills, map grids, caches
"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(os.environ.get("STL_DATA_DIR", ROOT.parent / "stl-hackathon-2026-grid-starter")).resolve()
GC_DATA = Path(os.environ.get("PRESNAP_GC_DATA_DIR", ROOT.parent / "presnap-gc-data")).resolve()
OUT = Path(os.environ.get("PRESNAP_OUT_DIR", ROOT.parent / "presnap-derived")).resolve()

if OUT == ROOT or ROOT in OUT.parents:
    raise SystemExit(f"PRESNAP_OUT_DIR must be outside the repo ({ROOT}); got {OUT}")
