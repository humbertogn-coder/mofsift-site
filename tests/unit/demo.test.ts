import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { START, csv, rows, show, valueOf, type Demo } from "../../src/lib/explorer.ts";
import { clashes, countAtoms, drawn, readCif } from "../../src/lib/crystal.ts";

const at = (path: string) => new URL(`../../${path}`, import.meta.url);
const demo: Demo = JSON.parse(readFileSync(at("src/data/demo.json"), "utf8"));
const zip = (name: string) => execFileSync("unzip", ["-p", at("public/demo/bundle.zip").pathname, name], { encoding: "utf8" });

/** A small CSV reader: quoted cells, and an empty cell is null. */
function read(text: string): Record<string, string | null>[] {
  const cells = (line: string) => [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map((m) => m[1].replace(/^"([\s\S]*)"$/, "$1").replace(/""/g, '"'));
  const [head, ...body] = text.trim().split("\n").map(cells);
  return body.map((row) => Object.fromEntries(head.map((key, i) => [key, row[i] || null])));
}

test("four structures: three selected, one excluded with its reason", () => {
  assert.equal(demo.structures.length, 4);
  const out = demo.structures.filter((s) => !s.selected);
  assert.deepEqual(out.map((s) => s.name), ["damaged_zn4o_bdc"]);
  assert.match(out[0].reason!, /closer than 0\.7 A/);
  assert.equal(out[0].geometries.relaxed, undefined);
  assert.ok(demo.structures.every((s) => s.selected === (s.reason === null)));
});

test("the exported bundle holds the selected rows only, with the same IDs, formulas and values", () => {
  const records = JSON.parse(zip("results/candidates.json"));
  const list = (records.candidates ?? records.records ?? records) as Record<string, unknown>[];
  const table = read(zip("results/candidates.csv"));
  const selected = demo.structures.filter((s) => s.selected);
  assert.deepEqual(table.map((r) => r.id).sort(), selected.map((s) => s.id).sort());
  assert.equal(list.length, selected.length);
  for (const s of selected) {
    const row = table.find((r) => r.id === s.id)!;
    assert.equal(row.formula, s.formula);
    assert.ok(Math.abs(Number(row.density) - Number(valueOf(s, "density", "as_given"))) < 1e-3);
  }
  const manifest = JSON.parse(zip("results/manifest.json"));
  assert.equal(manifest.mofsift_version, demo.versions.mofsift);
});

test("the table for download is the table of the page", () => {
  const table = read(readFileSync(at("public/demo/table.csv"), "utf8"));
  assert.equal(table.length, 4);
  for (const s of demo.structures) {
    const row = table.find((r) => r.id === s.id)!;
    assert.equal(row.selected === "true", s.selected);
    for (const key of ["lcd", "pld", "xtb_gap_closed_shell"]) {
      const value = valueOf(s, key, "as_given");
      if (value === null) assert.equal(row[key], null);
      else assert.ok(Math.abs(Number(row[key]) - Number(value)) < 1e-3, `${s.name} ${key}`);
    }
  }
});

test("every CIF file holds the atoms of its formula", () => {
  for (const s of demo.structures) {
    for (const g of Object.values(s.geometries)) {
      const atoms = countAtoms(readCif(readFileSync(at(`public/demo/cif/${g.file}`), "utf8")));
      assert.deepEqual(atoms, g.elements, g.file);
      const formula = Object.fromEntries([...s.formula.matchAll(/([A-Z][a-z]?)(\d*)/g)].map((m) => [m[1], Number(m[2] || 1)]));
      assert.deepEqual(atoms, formula);
      assert.equal(Object.values(atoms).reduce((a, b) => a + b, 0), s.checks.n_atoms);
    }
  }
});

test("what is drawn: the whole cell, whole molecules around it, and the pair that is too close", () => {
  for (const s of demo.structures) {
    for (const g of Object.values(s.geometries)) {
      const crystal = readCif(readFileSync(at(`public/demo/cif/${g.file}`), "utf8"));
      const [a, b, c] = crystal.cell;
      const volume = Math.abs(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]));
      assert.ok(Math.abs(volume - Number(g.values.volume)) < 0.01 * volume, "volume as in the table");
      const atoms = drawn(crystal, 1, Number(demo.settings.bond_factor));
      assert.equal(atoms.filter((x) => x.element === "Zn").length, 32, "eight nodes at the corners, four zinc atoms each");
      assert.ok(atoms.length >= Number(s.checks.n_atoms));
      const close = clashes(atoms, Number(demo.settings.min_distance));
      assert.equal(close.length > 0, !s.selected, s.name);
    }
  }
});

test("missing values are shown as missing, sorted last, and empty in the file", () => {
  assert.equal(show(null), "not calculated");
  assert.equal(show(0), "0");
  for (const descending of [false, true]) {
    const order = rows(demo.structures, { ...START, sort: "lcd", descending });
    assert.equal(order.at(-1)!.name, "damaged_zn4o_bdc");
    const values = order.slice(0, 3).map((s) => Number(valueOf(s, "lcd", "as_given")));
    assert.deepEqual(values, [...values].sort((a, b) => (descending ? b - a : a - b)));
  }
  const out = csv(rows(demo.structures, { ...START, view: "excluded" }), "as_given", demo.columns);
  const [row] = read(out);
  assert.equal(row.lcd, null);
  assert.equal(row.excluded_because, demo.structures.find((s) => !s.selected)!.reason);
});

test("filters: view, text, and nothing found", () => {
  assert.equal(rows(demo.structures, { ...START, view: "selected" }).length, 3);
  assert.equal(rows(demo.structures, { ...START, query: "BPDC" }).length, 1);
  assert.equal(rows(demo.structures, { ...START, query: "copper" }).length, 0);
});

test("numbers of the relaxed structure are not those of the given one", () => {
  const s = demo.structures.find((x) => x.name === "zn4o_bdc")!;
  assert.equal(s.geometries.as_given.descriptor_structure, "generated");
  assert.equal(s.geometries.relaxed!.descriptor_structure, "relaxed");
  assert.notEqual(valueOf(s, "lcd", "as_given"), valueOf(s, "lcd", "relaxed"));
  assert.notEqual(valueOf(s, "density", "as_given"), valueOf(s, "density", "relaxed"));
});

test("nothing public holds a path of the machine it was made on, or a restricted file", () => {
  const walk = (dir: string): string[] => readdirSync(at(dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  for (const file of walk("public")) {
    assert.ok(!/POTCAR|WAVECAR|CHGCAR|qmof/i.test(file), file);
    if (/\.(cif|csv|json|py|yaml|txt|svg)$/.test(file)) assert.ok(!/\/home\/|\/tmp\/|C:\\Users|@tamu/.test(readFileSync(at(file), "utf8")), file);
  }
  for (const name of ["results/manifest.json", "results/candidates.json", "results/candidates.csv"]) assert.ok(!/\/home\/|\/tmp\/|C:\\Users/.test(zip(name)), name);
});
