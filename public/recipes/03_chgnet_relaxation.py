r"""Relaxation with CHGNet, then pores and xTB levels: the four example structures of mofsift.

Reproduces the numbers of the explorer for the structure "relaxed with CHGNet".
Needs      Linux, macOS or WSL, and several GB for PyTorch. Run by us on Linux only.
Python     3.11, 3.12 or 3.13
Takes      about three minutes on two CPU cores

Install, in a folder of your choice (Windows PowerShell: .\.venv\Scripts\Activate.ps1 instead of "source ..."):

    git clone https://github.com/humbertogn-coder/mofsift.git
    cd mofsift
    git checkout 8c1296803af7d3aa655d8bca5803a88cd7236c12
    python -m venv .venv
    source .venv/bin/activate
    python -m pip install ".[relax,zeo,xtb]"
    cd ..

Run it where you want the results. It makes one new folder and never writes into one that exists:

    python 03_chgnet_relaxation.py
"""

import hashlib
import json
import platform
import shutil
import sys
from pathlib import Path

import mofsift as ms

COMMIT = "8c1296803af7d3aa655d8bca5803a88cd7236c12"
OUT = Path("mofsift_03_chgnet_relaxation")

if OUT.exists():
    sys.exit(f"{OUT}/ is already here. Move it or delete it, then run this again.")
OUT.mkdir()
ms.example_cifs(OUT / "cifs")

run = ms.screen(OUT / "cifs", workdir=OUT / "work", relax="chgnet", descriptors=["zeo", "xtb"])

run.table.to_csv(OUT / "all_structures.csv", index=False)  # every structure, the excluded one too
run.excluded.to_csv(OUT / "excluded.csv", index=False)  # what was left out, and why
run.export(OUT / "results")  # the selected ones: table, CIF files, manifest

(OUT / "relaxed").mkdir()
for row in run.table.itertuples():
    if row.descriptor_structure == "relaxed":  # not the one that failed the checks: it was never relaxed
        shutil.copy(run.structure_path(row.id, "relaxed"), OUT / "relaxed" / f"{row.name}_relaxed.cif")

files = sorted(p for p in OUT.rglob("*") if p.is_file() and "work" not in p.relative_to(OUT).parts)
info = {
    "recipe": "03_chgnet_relaxation.py",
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
