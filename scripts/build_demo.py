#!/usr/bin/env python3
"""Make the data of the explorer by running the three recipes of the site. Nothing is typed by hand.

    python scripts/build_demo.py --source ../mofsift-checkout --out .

``--source`` is a clean checkout of mofsift at ``verifiedCommit`` of site.config.json, and the Python that runs this has that
version installed with the extras relax, zeo and xtb (Linux). Both are checked: the installed files must be those of the
commit. Each recipe runs in an empty folder of its own, exactly as a reader downloads it. Writes

    src/data/demo.json          the table, the two geometries, the meaning of every column, commit, versions, checksums
    public/demo/cif/            the four CIF files as they ship with mofsift, and the three relaxed ones
    public/demo/table.csv       all four structures, numbers for the structure as given
    public/demo/table_relaxed.csv   the same for the structure relaxed with CHGNet
    public/demo/columns.csv     what every column means, and its unit
    public/demo/01_..., 02_..., 03_....zip   what each recipe wrote, without its work folder
    public/demo/bundle.zip, screen_cifs.py   the short script of the start page and the bundle it exports
    public/demo/manifest.json   every file above with its checksum, its recipe and its geometry

An exported bundle holds the selected rows only. The excluded structure is in the full tables.
"""

from __future__ import annotations

import argparse
import csv
import datetime
import hashlib
import io
import json
import math
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

import recipes

ROOT = Path(__file__).resolve().parents[1]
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
NUMBERS = ("n_atoms", "qc_pass", *CELL, *GEOMETRY, *XTB)
SAME_ATOMS = 1e-3  # angstrom; the CIF files are written with at least five decimals of a fractional coordinate


def plain(value):
    """JSON without NaN: a missing value is null and never zero. Numbers are those of the table of mofsift, not rounded again."""
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return None
    if hasattr(value, "item"):
        value = value.item()
    return None if str(value) in ("<NA>", "nan") else value


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_source(source: Path, commit: str) -> dict:
    """The checkout is clean and at the commit, and the installed package is the one of the checkout."""
    import mofsift

    git = lambda *a: subprocess.run(["git", "-C", str(source), *a], check=True, capture_output=True, text=True).stdout.strip()  # noqa: E731
    if git("rev-parse", "HEAD") != commit:
        raise SystemExit(f"build_demo: {source} is at {git('rev-parse', 'HEAD')}, and site.config.json says {commit}")
    if git("status", "--porcelain"):
        raise SystemExit(f"build_demo: {source} has changes that are not in the commit")
    installed, wanted = Path(mofsift.__file__).parent, source / "src/mofsift"
    files = [p.relative_to(wanted) for p in wanted.rglob("*") if p.is_file() and "__pycache__" not in p.parts]
    other = [str(p) for p in files if not (installed / p).is_file() or (installed / p).read_bytes() != (wanted / p).read_bytes()]
    if other:
        raise SystemExit(f"build_demo: the installed mofsift is not that of the commit; {len(other)} files differ, such as {other[0]}")
    return {"commit": commit, "commit_date": git("show", "-s", "--format=%cs", commit), "files_compared": len(files)}


def same_structure(a, b) -> bool:
    """Same cell and same atoms in the same order, within SAME_ATOMS."""
    import numpy as np
    from ase.geometry import find_mic

    if a.get_chemical_symbols() != b.get_chemical_symbols() or not np.allclose(a.cell, b.cell, atol=SAME_ATOMS):
        return False
    return float(find_mic(a.positions - b.positions, a.cell, pbc=True)[1].max()) < SAME_ATOMS


def pack(target: Path, folder: Path, root: str, extra: dict[str, str]) -> None:
    """The same files give the same bytes: fixed order and a fixed date."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        paths = {f"{root}/{p.relative_to(folder).as_posix()}": p.read_bytes() for p in folder.rglob("*") if p.is_file() and "work" not in p.relative_to(folder).parts}
        for name, body in sorted({**paths, **{k: v.encode() for k, v in extra.items()}}.items()):
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, body)


def cell(value) -> str:
    """As in src/lib/explorer.ts: a test compares the two."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def table(structures: list[dict], geometry: str, columns: dict) -> str:
    """All rows as src/lib/explorer.ts writes the visible ones."""
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["id", "name", "formula", "selected", "excluded_because", "geometry", "geometry_status", "descriptor_structure", *NUMBERS, "not_calculated_because", "units"])
    units = "; ".join(f"{c} {columns[c]['unit']}" for c in NUMBERS if columns[c]["unit"])
    for s in structures:
        g = s["geometries"].get(geometry)
        values = {**s["checks"], **(g["values"] if g else {})}
        writer.writerow(
            [cell(x) for x in (s["id"], s["name"], s["formula"], s["selected"], s["reason"], geometry, "available" if g else s["absent"][geometry], g["descriptor_structure"] if g else None)]
            + [cell(values.get(c)) for c in NUMBERS]
            + [cell(g["not_calculated"] if g else s["absent"][geometry]), units]
        )
    return out.getvalue()


def main() -> None:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--source", type=Path, required=True, help="clean checkout of mofsift at verifiedCommit")
    parser.add_argument("--out", type=Path, default=Path("."))
    args = parser.parse_args()
    out = args.out.resolve()

    import mofsift as ms
    import pandas as pd

    config = json.loads((ROOT / "site.config.json").read_text("utf-8"))
    source = check_source(args.source.resolve(), config["verifiedCommit"])
    here, files = Path.cwd(), {}
    with tempfile.TemporaryDirectory() as folder:
        os.chdir(folder)
        for name, body in recipes.texts().items():
            Path(name).write_text(body, encoding="utf-8")
            print(f"running {name}", flush=True)
            subprocess.run([sys.executable, name], check=True, stdout=subprocess.DEVNULL)
        by = {r.name[:2]: r for r in recipes.RECIPES}
        full = {k: pd.read_csv(Path(r.folder) / "all_structures.csv", keep_default_na=True).set_index("id") for k, r in by.items()}
        given_run, relaxed_run = (ms.load(Path(by[k].folder) / "work/screen.yaml") for k in ("02", "03"))
        excluded = pd.read_csv(Path(by["01"].folder) / "excluded.csv").set_index("id")

        Path("short").mkdir()
        os.chdir("short")
        Path("screen_cifs.py").write_text(SCRIPT, encoding="utf-8")
        said = subprocess.run([sys.executable, "screen_cifs.py"], check=True, capture_output=True, text=True).stdout.rstrip("\n")
        os.chdir("..")
        printed, summary = re.match(r"(.*?)\n(mofsift .*)", said, re.S).groups()
        summary = re.sub(r"full table: .*", "full table: work/05_filter.csv", summary)

        meanings = relaxed_run.columns.set_index("column")
        shown = [c for c in ("formula", *BASE, *CELL, *GEOMETRY, *XTB, *RELAX) if c in full["03"].columns]
        missing = sorted({*BASE, *CELL, *GEOMETRY, *XTB, *RELAX} - set(shown))
        if missing:
            raise SystemExit(f"build_demo: mofsift has no columns {missing}")
        columns = {c: {k: plain(meanings.loc[c, k]) for k in ("stage", "unit", "description")} for c in (*shown, "descriptor_structure")}

        cif = out / "public/demo/cif"
        shutil.rmtree(cif, ignore_errors=True)
        cif.mkdir(parents=True)
        structures = []
        for key, row in full["01"].iterrows():
            name, a, b = row["name"], full["02"].loc[key], full["03"].loc[key]
            initial = Path(by["02"].folder) / "cifs" / f"{name}.cif"
            shutil.copy(initial, cif / initial.name)
            atoms = given_run.structure(key, "initial")
            geometries = {
                "as_given": {
                    "file": initial.name,
                    "sha256": sha256(initial),
                    "values": {c: plain(a[c]) for c in (*CELL, *GEOMETRY, *XTB)},
                    "descriptor_structure": plain(a["descriptor_structure"]) if plain(a["describe_geometry_status"]) == "ok" else None,
                    "not_calculated": plain(a["describe_geometry_skip_reason"]),
                    "cell": [round(float(x), 3) for x in atoms.cell.cellpar()],
                    "elements": {e: atoms.get_chemical_symbols().count(e) for e in sorted(set(atoms.symbols))},
                }
            }
            absent = {}
            if plain(b["describe_relax_status"]) == "ok":
                file = Path(by["03"].folder) / "relaxed" / f"{name}_relaxed.cif"
                shutil.copy(file, cif / file.name)
                moved = relaxed_run.structure(key, "relaxed")
                geometries["relaxed"] = {
                    "file": file.name,
                    "sha256": sha256(file),
                    "values": {c: plain(b[f"relax_{c}"]) for c in CELL} | {c: plain(b[c]) for c in (*GEOMETRY, *XTB)},
                    "descriptor_structure": plain(b["descriptor_structure"]) if plain(b["describe_geometry_status"]) == "ok" else None,
                    "not_calculated": plain(b["describe_geometry_skip_reason"]),
                    "cell": [round(float(x), 3) for x in moved.cell.cellpar()],
                    "elements": {e: moved.get_chemical_symbols().count(e) for e in sorted(set(moved.symbols))},
                    "relaxation": {c: plain(b[c]) for c in RELAX},
                }
            else:
                absent["relaxed"] = plain(b["describe_relax_skip_reason"])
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
                    "absent": absent,
                }
            )

        # Every CIF file in a bundle is the structure of its ID, in the geometry that the bundle is about.
        from ase.io import read

        compared = 0
        for k, r in by.items():
            for path in sorted((Path(r.folder) / "results/structures").glob("*.cif")):
                s = next(s for s in structures if s["id"] == path.stem)
                kinds = [g for g, v in s["geometries"].items() if same_structure(read(path), read(cif / v["file"]))]
                if kinds != [r.geometry]:
                    raise SystemExit(f"build_demo: {r.name}: {path.name} is {kinds}, not {r.geometry}")
                compared += 1

        checksums = {plain(x) for x in full["03"]["relax_model_checksum"]} - {None}
        made = datetime.date.today().isoformat()
        demo = {
            "schema_version": 2,
            "origin": "mofsift.example_cifs: hypothetical structures assembled with PORMAKE for the examples (MIT)",
            "source": {**source, "made_on": made, "python": platform.python_version(), "system": platform.system()},
            "versions": {k: v for k, v in relaxed_run.versions.items() if v},
            "printed": printed,
            "summary": summary,
            "script": SCRIPT,
            "recipes": [
                {"file": r.file, "zip": f"{r.name}.zip", "title": r.title, "geometry": r.geometry, "extras": r.extras, "reproduces": r.reproduces, "needs": r.needs, "time": r.time, "structures": len(full[k]), "selected": int(full[k]["filter_pass"].sum())}
                for k, r in by.items()
            ],
            "columns": columns,
            "settings": {
                "bond_factor": given_run.config.qc.bond_factor,
                "min_distance": given_run.config.qc.min_distance,
                "min_distance_heavy": given_run.config.qc.min_distance_heavy,
                "probe_radius": given_run.config.describe.geometry.probe_radius,
                "xtb_method": given_run.config.describe.xtb.method,
                "relax_backend": relaxed_run.config.describe.relax.backend,
                "relax_fmax": relaxed_run.config.describe.relax.fmax,
                "relax_max_steps": relaxed_run.config.describe.relax.max_steps,
                "relax_model": plain(full["03"]["relax_model"].dropna().iloc[0]),
                "relax_model_sha256": checksums.pop() if len(checksums) == 1 else None,
            },
            "structures": structures,
        }
        demo["settings"] = {k: v for k, v in demo["settings"].items() if v is not None}
        public = out / "public/demo"
        (public / "table.csv").write_text(table(structures, "as_given", columns), encoding="utf-8", newline="\n")
        (public / "table_relaxed.csv").write_text(table(structures, "relaxed", columns), encoding="utf-8", newline="\n")
        with (public / "columns.csv").open("w", encoding="utf-8", newline="") as handle:
            writer = csv.writer(handle, lineterminator="\n")
            writer.writerow(["column", "unit", "description"])
            writer.writerows([c, m["unit"] or "", m["description"] or ""] for c, m in columns.items())
        (public / "screen_cifs.py").write_text(SCRIPT, encoding="utf-8", newline="\n")
        pack(public / "bundle.zip", Path("short/results"), "results", {})
        for r in by.values():
            pack(public / f"{r.name}.zip", Path(r.folder), r.folder, {f"{r.folder}/{r.file}": Path(r.file).read_text("utf-8")})
            files[f"{r.name}.zip"] = {"recipe": r.file, "geometry": r.geometry, "holds": "all rows, the excluded ones, the bundle of the selected ones, the CIF files, the recipe"}
        files["bundle.zip"] = {"recipe": "screen_cifs.py", "geometry": "as_given", "holds": "the exported bundle: selected structures only"}
        files["table.csv"] = {"recipe": by["02"].file, "geometry": "as_given", "holds": "all structures"}
        files["table_relaxed.csv"] = {"recipe": by["03"].file, "geometry": "relaxed", "holds": "all structures"}
        files["columns.csv"] = {"holds": "meaning and unit of every column"}
        files["screen_cifs.py"] = {"holds": "the short script of the start page"}
        for s in structures:
            for kind, g in s["geometries"].items():
                files[f"cif/{g['file']}"] = {"id": s["id"], "geometry": kind, "recipe": (by["03"] if kind == "relaxed" else by["02"]).file}
        listing = {name: {"sha256": sha256(public / name), "bytes": (public / name).stat().st_size, **about} for name, about in sorted(files.items())}
        manifest = {"schema_version": 1, "mofsift_commit": source["commit"], "made_on": made, "versions": demo["versions"], "settings": demo["settings"], "files": listing}
        (public / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8", newline="\n")
        text = json.dumps(demo, indent=1, ensure_ascii=False) + "\n"
        (out / "src/data/demo.json").write_text(text, encoding="utf-8", newline="\n")

        bodies = {p.name: p.read_bytes() for p in public.rglob("*") if p.is_file()} | {"demo.json": text.encode()}
        for name in [n for n in bodies if n.endswith(".zip")]:
            with zipfile.ZipFile(public / name) as archive:
                bodies |= {f"{name}:{i}": archive.read(i) for i in archive.namelist()}
        for name, body in bodies.items():
            for leak in (folder, str(here), str(source), "/home/", "/tmp/", "C:\\Users", "@tamu"):
                if not name.endswith((".zip", ".png")) and leak.encode() in body:
                    raise SystemExit(f"build_demo: {name} holds a path or an address of this machine ({leak})")
        os.chdir(here)
    print(f"{len(structures)} structures, {sum(s['selected'] for s in structures)} selected; {compared} CIF files in bundles compared; commit {source['commit'][:7]}")


if __name__ == "__main__":
    main()
