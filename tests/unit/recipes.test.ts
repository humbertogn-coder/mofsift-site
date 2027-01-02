/** The files for download, as they are saved here. Running the recipes again is another test: see "Run a recipe" in the README. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { countAtoms, readCif } from "../../src/lib/crystal.ts";
import type { Demo } from "../../src/lib/explorer.ts";

const at = (path: string) => new URL(`../../${path}`, import.meta.url);
const demo: Demo = JSON.parse(readFileSync(at("src/data/demo.json"), "utf8"));
const config = JSON.parse(readFileSync(at("site.config.json"), "utf8"));
const inside = (zip: string, name: string) => execFileSync("unzip", ["-p", at(`public/demo/${zip}`).pathname, name], { maxBuffer: 1 << 26 });
const names = (zip: string) => execFileSync("unzip", ["-Z1", at(`public/demo/${zip}`).pathname], { encoding: "utf8" }).trim().split("\n");
const sha = (body: Buffer) => createHash("sha256").update(body).digest("hex");
const rowsOf = (csv: string) => csv.trim().split("\n").length - 1;

test("the recipes are what scripts/recipes.py writes for the commit of the site", () => {
  execFileSync("python3", [at("scripts/recipes.py").pathname, "--check"], { stdio: "pipe" });
});

for (const recipe of demo.recipes) {
  const folder = `mofsift_${recipe.file.replace(/\.py$/, "")}`;
  test(`${recipe.zip}: whole, with all rows, the reason of the excluded one, and the right structures`, () => {
    execFileSync("unzip", ["-tq", at(`public/demo/${recipe.zip}`).pathname]);
    assert.ok(names(recipe.zip).every((n) => n.startsWith(`${folder}/`) && !/\/work\//.test(n)));
    const script = inside(recipe.zip, `${folder}/${recipe.file}`).toString();
    assert.equal(script, readFileSync(at(`public/recipes/${recipe.file}`), "utf8"));
    assert.ok(script.includes(`git checkout ${config.verifiedCommit}`) && /3\.11, 3\.12 or 3\.13/.test(script));
    // The recipe wrote down the checksum of everything it made.
    const info = JSON.parse(inside(recipe.zip, `${folder}/run_info.json`).toString());
    assert.equal(info.written_for_commit, config.verifiedCommit);
    assert.deepEqual([info.structures, info.selected], [4, 3]);
    assert.deepEqual(Object.keys(info.sha256).sort(), names(recipe.zip).map((n) => n.slice(folder.length + 1)).filter((n) => n !== "run_info.json" && n !== recipe.file).sort());
    for (const [name, sum] of Object.entries(info.sha256)) assert.equal(sha(inside(recipe.zip, `${folder}/${name}`)), sum, name);
    assert.equal(rowsOf(inside(recipe.zip, `${folder}/all_structures.csv`).toString()), 4);
    const excluded = inside(recipe.zip, `${folder}/excluded.csv`).toString();
    assert.equal(rowsOf(excluded), 1);
    assert.ok(excluded.includes("damaged_zn4o_bdc") && excluded.includes("closer than 0.7 A"));
    const manifest = JSON.parse(inside(recipe.zip, `${folder}/results/manifest.json`).toString());
    assert.equal(manifest.mofsift_version, demo.versions.mofsift);
    // Every CIF file of the bundle is the structure of its ID in the geometry of the recipe.
    for (const s of demo.structures) {
      const name = `${folder}/results/structures/${s.id}.cif`;
      assert.equal(names(recipe.zip).includes(name), s.selected);
      if (!s.selected) continue;
      const text = inside(recipe.zip, name);
      const g = s.geometries[recipe.geometry]!;
      assert.deepEqual(countAtoms(readCif(text.toString())), g.elements);
      assert.equal(sha(text), g.sha256, "the same bytes as the CIF file of the explorer");
    }
  });
}

test("only what a recipe calculates has numbers", () => {
  const head = (r: number) => inside(demo.recipes[r].zip, `mofsift_${demo.recipes[r].file.replace(/\.py$/, "")}/all_structures.csv`).toString().split("\n");
  const value = (lines: string[], name: string, column: string) => lines.find((l) => l.split(",")[1] === name)!.split(",")[lines[0].split(",").indexOf(column)];
  assert.equal(value(head(0), "zn4o_bdc", "lcd"), "");
  assert.equal(Number(value(head(1), "zn4o_bdc", "lcd")), demo.structures.find((s) => s.name === "zn4o_bdc")!.geometries.as_given.values.lcd);
  assert.equal(Number(value(head(2), "zn4o_bdc", "lcd")), demo.structures.find((s) => s.name === "zn4o_bdc")!.geometries.relaxed!.values.lcd);
});
