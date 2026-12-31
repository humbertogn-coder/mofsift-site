#!/usr/bin/env python3
"""Compare what a recipe wrote on your computer with the numbers of the explorer.

    python scripts/compare_run.py mofsift_02_geometry_and_xtb [more folders]

IDs, counts, reasons, missing values and the input files have to be equal. Calculated numbers may differ by the tolerances
below, which leave room for another machine and other versions of the programs; we have not measured either. On one Linux
machine, with one and with two threads, nothing differed. After a relaxation there is more room, because it stops at a force
limit and not at a point; the limits are still a part of what the relaxation itself changes. Needs Python only.
"""

from __future__ import annotations

import csv
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SAME_FILE = {"density": 1e-4, "volume": 0.01, "lcd": 0.02, "pld": 0.02, "accessible_surface_m2_g": 20.0, "accessible_volume_fraction": 0.005, "xtb_gap_closed_shell": 0.02}
RELAXED = {"density": 0.005, "volume": 15.0, "lcd": 0.1, "pld": 0.1, "accessible_surface_m2_g": 80.0, "accessible_volume_fraction": 0.02, "xtb_gap_closed_shell": 0.1}


def compare(folder: Path, demo: dict) -> tuple[list[str], dict[str, float]]:
    info = json.loads((folder / "run_info.json").read_text("utf-8"))
    recipe = next(r for r in demo["recipes"] if r["file"] == info["recipe"])
    kind = recipe["geometry"]
    limits = RELAXED if kind == "relaxed" else SAME_FILE
    if not recipe["extras"]:  # the basic recipe calculates no pores and no levels
        limits = {k: v for k, v in SAME_FILE.items() if k in ("density", "volume")}
    with (folder / "all_structures.csv").open(encoding="utf-8", newline="") as handle:
        rows = {r["id"]: r for r in csv.DictReader(handle)}
    with (folder / "excluded.csv").open(encoding="utf-8", newline="") as handle:
        excluded = {r["id"]: r["reason"] for r in csv.DictReader(handle)}
    wrong: list[str] = []
    largest: dict[str, float] = {}

    def equal(what: str, mine, theirs) -> None:
        if mine != theirs:
            wrong.append(f"{what}: {mine!r}, and the site has {theirs!r}")

    equal("commit", info["written_for_commit"], demo["source"]["commit"])
    equal("IDs", sorted(rows), sorted(s["id"] for s in demo["structures"]))
    equal("excluded, with reasons", excluded, {s["id"]: s["reason"] for s in demo["structures"] if not s["selected"]})
    equal("CIF files in the bundle", sorted(p.stem for p in (folder / "results/structures").glob("*.cif")), sorted(s["id"] for s in demo["structures"] if s["selected"]))
    for s in demo["structures"]:
        row, g = rows.get(s["id"]), s["geometries"].get(kind)
        if row is None:
            continue
        given = s["geometries"]["as_given"]
        cif = (folder / "cifs" / given["file"]).read_bytes().replace(b"\r\n", b"\n")
        equal(f"{s['name']}: input file", hashlib.sha256(cif).hexdigest(), given["sha256"])
        equal(f"{s['name']}: formula", row["formula"], s["formula"])
        for column, limit in limits.items():
            name = f"relax_{column}" if kind == "relaxed" and column in ("density", "volume") else column
            mine, theirs = row[name], g["values"][column] if g else None
            if mine == "" or theirs is None:
                equal(f"{s['name']}: {column} missing", mine == "", theirs is None)
                continue
            off = abs(float(mine) - theirs)
            largest[column] = max(largest.get(column, 0.0), off)
            if off > limit:
                wrong.append(f"{s['name']}: {column} {mine}, and the site has {theirs}; more than {limit} apart")
        if not recipe["extras"]:
            equal(f"{s['name']}: no pores asked for", row["lcd"], "")
    return wrong, largest


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    demo = json.loads((ROOT / "src/data/demo.json").read_text("utf-8"))
    bad = 0
    for folder in map(Path, sys.argv[1:]):
        wrong, largest = compare(folder, demo)
        bad += bool(wrong)
        print(f"{folder.name}: {'differs' if wrong else 'agrees'}; largest differences: " + ", ".join(f"{k} {v:g}" for k, v in largest.items()))
        for line in wrong:
            print(f"  {line}")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
