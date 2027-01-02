"""The three recipes of the site, written from one set of parameters.

    python scripts/recipes.py            # writes public/recipes/01_..., 02_..., 03_...
    python scripts/recipes.py --check    # fails when a file differs from what this module writes

The commit comes from ``verifiedCommit`` in site.config.json, so a recipe always installs the version that the rest of
the site speaks of. ``scripts/build_demo.py`` runs these very files to make the data of the explorer.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class Recipe:
    name: str
    title: str
    extras: str
    call: str
    reproduces: str
    needs: str
    time: str
    geometry: str  # the geometry of the explorer that it belongs to
    saves_relaxed: bool = False

    @property
    def file(self) -> str:
        return f"{self.name}.py"

    @property
    def folder(self) -> str:
        return f"mofsift_{self.name}"


RECIPES = [
    Recipe(
        name="01_basic_screening",
        title="Structural checks and composition",
        extras="",
        call='descriptors=["composition"]',
        reproduces="which structures pass, why one is left out, and the basic bundle. No pores and no xTB levels.",
        needs="Linux, macOS or Windows. No optional program.",
        time="seconds",
        geometry="as_given",
    ),
    Recipe(
        name="02_geometry_and_xtb",
        title="Pores and xTB levels, structure as given",
        extras="zeo,xtb",
        call='descriptors=["zeo", "xtb"]',
        reproduces='the numbers of the explorer for the structure "as given".',
        needs="Linux, macOS or WSL: pyzeo (Zeo++) and tblite (xTB) have no Windows builds. Run by us on Linux only.",
        time="less than a minute",
        geometry="as_given",
    ),
    Recipe(
        name="03_chgnet_relaxation",
        title="Relaxation with CHGNet, then pores and xTB levels",
        extras="relax,zeo,xtb",
        call='relax="chgnet", descriptors=["zeo", "xtb"]',
        reproduces='the numbers of the explorer for the structure "relaxed with CHGNet".',
        needs="Linux, macOS or WSL, and several GB for PyTorch. Run by us on Linux only.",
        time="about three minutes on two CPU cores",
        geometry="relaxed",
        saves_relaxed=True,
    ),
]

TEMPLATE = '''r"""{title}: the four example structures of mofsift.

Reproduces {reproduces}
Needs      {needs}
Python     3.11, 3.12 or 3.13
Takes      {time}

Install, in a folder of your choice (Windows PowerShell: .\\.venv\\Scripts\\Activate.ps1 instead of "source ..."):

    git clone {repository}.git
    cd mofsift
    git checkout {commit}
    python -m venv .venv
    source .venv/bin/activate
    python -m pip install {package}
    cd ..

Run it where you want the results. It makes one new folder and never writes into one that exists:

    python {file}
"""

import hashlib
import json
import platform
import shutil
import sys
from pathlib import Path

import mofsift as ms

COMMIT = "{commit}"
OUT = Path("{folder}")

if OUT.exists():
    sys.exit(f"{{OUT}}/ is already here. Move it or delete it, then run this again.")
OUT.mkdir()
ms.example_cifs(OUT / "cifs")

run = ms.screen(OUT / "cifs", workdir=OUT / "work", {call})

run.table.to_csv(OUT / "all_structures.csv", index=False)  # every structure, the excluded one too
run.excluded.to_csv(OUT / "excluded.csv", index=False)  # what was left out, and why
run.export(OUT / "results")  # the selected ones: table, CIF files, manifest
{relaxed}
files = sorted(p for p in OUT.rglob("*") if p.is_file() and "work" not in p.relative_to(OUT).parts)
info = {{
    "recipe": "{file}",
    "written_for_commit": COMMIT,
    "versions": run.versions,
    "python": platform.python_version(),
    "system": platform.system(),
    "structures": len(run.table),
    "selected": len(run.selected),
    "sha256": {{p.relative_to(OUT).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in files}},
}}
(OUT / "run_info.json").write_text(json.dumps(info, indent=2) + "\\n", encoding="utf-8")

print(run.summary())
'''

RELAXED = '''
(OUT / "relaxed").mkdir()
for row in run.table.itertuples():
    if row.descriptor_structure == "relaxed":  # not the one that failed the checks: it was never relaxed
        shutil.copy(run.structure_path(row.id, "relaxed"), OUT / "relaxed" / f"{row.name}_relaxed.cif")
'''


def text(recipe: Recipe, commit: str, repository: str) -> str:
    body = TEMPLATE.format(
        title=recipe.title,
        reproduces=recipe.reproduces,
        needs=recipe.needs,
        time=recipe.time,
        repository=repository,
        commit=commit,
        package=f'".[{recipe.extras}]"' if recipe.extras else ".",
        file=recipe.file,
        folder=recipe.folder,
        call=recipe.call,
        relaxed=RELAXED if recipe.saves_relaxed else "",
    )
    return body if recipe.saves_relaxed else body.replace("import shutil\n", "")


def texts() -> dict[str, str]:
    config = json.loads((ROOT / "site.config.json").read_text("utf-8"))
    return {r.file: text(r, config["verifiedCommit"], config["repository"]) for r in RECIPES}


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    folder = ROOT / "public/recipes"
    stale = []
    for name, body in texts().items():
        path = folder / name
        if args.check:
            if not path.is_file() or path.read_text("utf-8") != body:
                stale.append(name)
        else:
            path.write_text(body, encoding="utf-8", newline="\n")
    if stale:
        print("differs from scripts/recipes.py:", ", ".join(stale))
        return 1
    print(f"{len(RECIPES)} recipes {'are current' if args.check else 'written'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
