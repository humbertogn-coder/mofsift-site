#!/usr/bin/env python3
"""Make the data of the explorer from a real run of mofsift. Nothing is typed by hand.

    python scripts/build_demo.py --out .

Needs mofsift with the extras relax, zeo and xtb (Linux). Writes

    src/data/demo.json          the table, the two geometries, the meaning of every column, the versions
    public/demo/cif/            the four CIF files as they ship with mofsift, and the three relaxed ones
    public/demo/table.csv       all four structures, the excluded one too
    public/demo/bundle.zip      what run.export() wrote: the three selected structures
    public/demo/screen_cifs.py  the script

The exported bundle holds the selected rows only. The excluded structure therefore comes from ``run.table`` and
``run.excluded``, into a table of its own; the bundle is not touched.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

SCRIPT = '''import mofsift as ms

ms.example_cifs("cifs")  # four small structures that ship with mofsift
run = ms.screen("cifs/", workdir="work", descriptors=["composition"])

print(run.table[["id", "formula", "qc_pass"]])
print(run.summary())
run.export("results/")
'''
GEOMETRY = ("lcd", "pld", "accessible_surface_m2_g", "accessible_volume_fraction")
XTB = ("xtb_gap_closed_shell", "xtb_reliability")
BASE = ("n_atoms", "qc_dimensionality", "qc_pass", "qc_reasons")
CELL = ("density", "volume")
RELAX = ("relax_converged", "relax_pass", "relax_volume_change", "relax_max_angle_change", "relax_n_steps", "relax_model")


def plain(value):
    """JSON without NaN: a missing value is null and never zero."""
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return None
    if hasattr(value, "item"):
        value = value.item()
    if str(value) in ("<NA>", "nan"):
        return None
    if isinstance(value, float):
        return round(value, 4)
    return value


def main() -> None:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--out", type=Path, default=Path("."))
    args = parser.parse_args()
    out = args.out.resolve()

    import mofsift as ms

    here = Path.cwd()
    with tempfile.TemporaryDirectory() as folder:
        os.chdir(folder)
        ms.example_cifs("cifs")
        first = ms.screen("cifs/", workdir="work", descriptors=["composition"], progress=False)
        printed = first.table[["id", "formula", "qc_pass"]].to_string()
        summary = re.sub(r"full table: .*", "full table: work/05_filter.csv", first.summary())
        first.export("results/")
        given = ms.screen("cifs/", workdir="work_given", descriptors=["zeo", "xtb"], progress=False)
        relaxed = ms.screen(
            "cifs/", workdir="work_relaxed", relax="chgnet", descriptors=["zeo", "xtb"], progress=False
        )
        meanings = relaxed.columns.set_index("column")
        shown = [c for c in ("formula", *BASE, *CELL, *GEOMETRY, *XTB, *RELAX) if c in relaxed.table.columns]
        missing = sorted({*BASE, *CELL, *GEOMETRY, *XTB, *RELAX} - set(shown))
        if missing:
            raise SystemExit(f"build_demo: mofsift has no columns {missing}")

        cif = out / "public/demo/cif"
        shutil.rmtree(cif, ignore_errors=True)
        cif.mkdir(parents=True)
        structures = []
        excluded = first.excluded.set_index("id")
        for _, row in first.table.iterrows():
            key, name = row["id"], row["name"]
            a = given.table.set_index("id").loc[key]
            b = relaxed.table.set_index("id").loc[key]
            shutil.copy(Path("cifs") / f"{name}.cif", cif / f"{name}.cif")
            atoms = given.structure(key, "initial")
            geometries = {
                "as_given": {
                    "file": f"{name}.cif",
                    "values": {c: plain(a[c]) for c in (*CELL, *GEOMETRY, *XTB)},
                    "descriptor_structure": plain(a["descriptor_structure"]),
                    "cell": [round(float(x), 3) for x in atoms.cell.cellpar()],
                    "elements": {e: atoms.get_chemical_symbols().count(e) for e in sorted(set(atoms.symbols))},
                }
            }
            if plain(b["relax_pass"]) is not None:
                moved = relaxed.structure(key, "relaxed")
                shutil.copy(relaxed.structure_path(key, "relaxed"), cif / f"{name}_relaxed.cif")
                geometries["relaxed"] = {
                    "file": f"{name}_relaxed.cif",
                    "values": {c: plain(b[f"relax_{c}"]) for c in CELL} | {c: plain(b[c]) for c in (*GEOMETRY, *XTB)},
                    "descriptor_structure": plain(b["descriptor_structure"]),
                    "cell": [round(float(x), 3) for x in moved.cell.cellpar()],
                    "elements": {e: moved.get_chemical_symbols().count(e) for e in sorted(set(moved.symbols))},
                    "relaxation": {c: plain(b[c]) for c in RELAX},
                }
            structures.append(
                {
                    "id": key,
                    "name": name,
                    "formula": row["formula"],
                    "selected": bool(row["filter_pass"]),
                    "reason": plain(excluded.loc[key, "reason"]) if key in excluded.index else None,
                    "not_satisfied": plain(excluded.loc[key, "not_satisfied"]) if key in excluded.index else None,
                    "checks": {c: plain(a[c]) for c in BASE},
                    "geometries": geometries,
                }
            )
        demo = {
            "schema_version": 1,
            "origin": "mofsift.example_cifs: hypothetical structures assembled with PORMAKE for the examples (MIT)",
            "versions": {k: v for k, v in relaxed.versions.items() if v},
            "printed": printed,
            "summary": summary,
            "script": SCRIPT,
            "columns": {
                c: {
                    "stage": plain(meanings.loc[c, "stage"]),
                    "unit": plain(meanings.loc[c, "unit"]),
                    "description": plain(meanings.loc[c, "description"]),
                }
                for c in (*shown, "descriptor_structure")
            },
            "settings": {
                "bond_factor": given.config.qc.bond_factor,
                "min_distance": given.config.qc.min_distance,
                "min_distance_heavy": given.config.qc.min_distance_heavy,
                "probe_radius": given.config.describe.geometry.probe_radius,
                "xtb_method": given.config.describe.xtb.method,
                "relax_backend": relaxed.config.describe.relax.backend,
                "relax_fmax": relaxed.config.describe.relax.fmax,
            },
            "structures": structures,
        }
        table = given.table[["id", "name", "formula", "filter_pass", *BASE, *CELL, *GEOMETRY, *XTB, "descriptor_structure"]]
        table.to_csv(out / "public/demo/table.csv", index=False, lineterminator="\n")
        with zipfile.ZipFile(out / "public/demo/bundle.zip", "w", zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(p for p in Path("results").rglob("*") if p.is_file()):
                info = zipfile.ZipInfo(path.as_posix(), date_time=(2026, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                archive.writestr(info, path.read_bytes())
        text = json.dumps(demo, indent=1, ensure_ascii=False) + "\n"
        texts = [text, (out / "public/demo/table.csv").read_text(), *(p.read_text() for p in Path("results").rglob("*.*"))]
        for body in (*texts, *(p.read_text() for p in cif.iterdir())):
            for leak in (folder, str(here), "/home/", "/tmp/", "C:\\\\Users"):
                if leak in body:
                    raise SystemExit(f"build_demo: a path of this machine is in the output ({leak})")
        (out / "src/data/demo.json").write_text(text, encoding="utf-8", newline="\n")
        (out / "public/demo/screen_cifs.py").write_text(SCRIPT, encoding="utf-8", newline="\n")
        os.chdir(here)
    print(f"{len(structures)} structures, {sum(s['selected'] for s in structures)} selected")


if __name__ == "__main__":
    main()
