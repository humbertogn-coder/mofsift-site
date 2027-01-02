r"""Structural checks and composition: the four example structures of mofsift.

Reproduces which structures pass, why one is left out, and the basic bundle. No pores and no xTB levels.
Needs      Linux, macOS or Windows. No optional program.
Python     3.11, 3.12 or 3.13
Takes      seconds

Install, in a folder of your choice (Windows PowerShell: .\.venv\Scripts\Activate.ps1 instead of "source ..."):

    git clone https://github.com/humbertogn-coder/mofsift.git
    cd mofsift
    git checkout 55255de7dfec906f22780457d3892a3f7e3f1fc7
    python -m venv .venv
    source .venv/bin/activate
    python -m pip install .
    cd ..

Run it where you want the results. It makes one new folder and never writes into one that exists:

    python 01_basic_screening.py
"""

import hashlib
import json
import platform
import sys
from pathlib import Path

import mofsift as ms

COMMIT = "55255de7dfec906f22780457d3892a3f7e3f1fc7"
OUT = Path("mofsift_01_basic_screening")

if OUT.exists():
    sys.exit(f"{OUT}/ is already here. Move it or delete it, then run this again.")
OUT.mkdir()
ms.example_cifs(OUT / "cifs")

run = ms.screen(OUT / "cifs", workdir=OUT / "work", descriptors=["composition"])

run.table.to_csv(OUT / "all_structures.csv", index=False)  # every structure, the excluded one too
run.excluded.to_csv(OUT / "excluded.csv", index=False)  # what was left out, and why
run.export(OUT / "results")  # the selected ones: table, CIF files, manifest

files = sorted(p for p in OUT.rglob("*") if p.is_file() and "work" not in p.relative_to(OUT).parts)
info = {
    "recipe": "01_basic_screening.py",
    "written_for_commit": COMMIT,
    "versions": run.versions,
    "python": platform.python_version(),
    "system": platform.system(),
    "structures": len(run.table),
    "selected": len(run.selected),
    "sha256": {p.relative_to(OUT).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in files},
}
(OUT / "run_info.json").write_text(json.dumps(info, indent=2) + "\n", encoding="utf-8")

print(run.summary())
