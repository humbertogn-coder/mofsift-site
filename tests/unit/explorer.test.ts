import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { START, address, caption, csv, fromAddress, next, numbersFrom, porePass, reset, rows, show, valueOf, whyAbsent, type Demo, type Geometry, type GeometryName, type State } from "../../src/lib/explorer.ts";

const at = (path: string) => new URL(`../../${path}`, import.meta.url);
const demo: Demo = JSON.parse(readFileSync(at("src/data/demo.json"), "utf8"));
const reference = JSON.parse(readFileSync(at("tests/fixtures/reference.json"), "utf8"));
const all = demo.structures;
const id = (name: string) => all.find((s) => s.name === name)!.id;
const start = reset(all, START);

test("the values that readers are told about are those of the reference", () => {
  assert.deepEqual(all.map((s) => s.name).sort(), Object.keys(reference.structures).sort());
  for (const s of all) {
    const wanted = reference.structures[s.name];
    assert.equal(s.id, wanted.id);
    assert.equal(s.selected, wanted.selected);
    assert.equal(Boolean(s.geometries.relaxed), wanted.relaxed !== null);
    for (const g of ["as_given", "relaxed"] as GeometryName[]) {
      assert.equal(valueOf(s, "pld", g), wanted[g]?.pld ?? null, `${s.name} ${g} pld`);
      assert.equal(valueOf(s, "xtb_gap_closed_shell", g), wanted[g]?.gap ?? null, `${s.name} ${g} gap`);
      const text = reference.shown[s.name]?.[g];
      if (text) assert.deepEqual([show(valueOf(s, "pld", g), 2), show(valueOf(s, "xtb_gap_closed_shell", g), 2)], text);
    }
  }
  assert.equal(all.find((s) => !s.selected)!.reason, reference.excluded_because);
});

test("pld >= 9.8 keeps two structures as given and one after the relaxation", () => {
  assert.deepEqual(porePass(all, "as_given", 9.8).map((s) => s.name).sort(), ["zn4o_bdc", "zn4o_bpdc"]);
  assert.deepEqual(porePass(all, "relaxed", 9.8).map((s) => s.name), ["zn4o_bpdc"]);
});

test("whatever changes, the selected structure is a visible row or there is none", () => {
  const changes: Partial<State>[] = [
    ...(["all", "selected", "excluded"] as const).map((view) => ({ view })),
    ...["", "bdc", "bpdc", "copper", "damaged", "C24H12"].map((query) => ({ query })),
    ...(["as_given", "relaxed"] as const).map((geometry) => ({ geometry })),
    { sort: "lcd", descending: false }, { sort: "pld", descending: true }, { sort: null },
    ...all.map((s) => ({ selected: s.id })),
  ];
  let state = start;
  let seed = 7;
  for (let i = 0; i < 5000; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const before = state;
    const change = changes[Math.floor((seed / 2147483648) * changes.length)];
    state = next(all, state, change);
    const visible = rows(all, state).map((s) => s.id);
    if (visible.length === 0) assert.equal(state.selected, null);
    else assert.ok(visible.includes(state.selected!));
    if (!("selected" in change) && before.selected && visible.includes(before.selected)) assert.equal(state.selected, before.selected, "still visible, so kept");
    else if (!("selected" in change) && visible.length) assert.equal(state.selected, visible[0], "else the first visible row");
  }
});

test("reset keeps the structure, and brings one back when there is none", () => {
  assert.equal(start.selected, id("zn4o_bdc"));
  const other = next(all, start, { selected: id("zn4o_bpdc"), view: "selected", query: "bpdc", geometry: "relaxed", sort: "lcd" });
  assert.deepEqual(reset(all, other), { ...START, selected: id("zn4o_bpdc") });
  assert.equal(reset(all, next(all, start, { query: "copper" })).selected, id("zn4o_bdc"));
});

test("an address and a state say the same", () => {
  for (const s of all)
    for (const geometry of ["as_given", "relaxed"] as const) {
      const state = next(all, start, { selected: s.id, geometry });
      assert.deepEqual(fromAddress(all, start, address(state)), { state, unknown: null });
    }
  assert.equal(address({ ...start, selected: null }), "");
  assert.deepEqual(fromAddress(all, START, `#${id("zn4o_bpdc")}`).state.selected, id("zn4o_bpdc"), "addresses of the first version work");
  assert.deepEqual(fromAddress(all, start, "#msf-none"), { state: start, unknown: "msf-none" });
  assert.equal(fromAddress(all, start, "#%E0%A4%A").unknown, "%E0%A4%A");
  const hidden = fromAddress(all, next(all, start, { view: "selected" }), `#${id("damaged_zn4o_bdc")}`).state;
  assert.equal(hidden.view, "all");
  assert.equal(hidden.selected, id("damaged_zn4o_bdc"));
});

test("the caption tells visible rows, rows of the category and all rows apart", () => {
  const say = (change: Partial<State>) => caption(all, next(all, start, change));
  assert.equal(say({}), "Showing all 4 structures. Numbers for the structure as given.");
  assert.match(say({ view: "excluded" }), /^Showing 1 excluded structure out of 4 total\./);
  assert.match(say({ view: "selected", geometry: "relaxed" }), /^Showing 3 selected structures out of 4 total\. Numbers for the structure relaxed with CHGNet\.$/);
  assert.match(say({ view: "selected", query: "bpdc" }), /^Showing 1 of 3 selected structures for the search “bpdc”, 4 in total\./);
  assert.match(say({ query: "copper" }), /^Showing 0 of 4 structures for the search “copper”\./);
});

test("a geometry that does not exist has a reason and no numbers", () => {
  const s = all.find((x) => !x.selected)!;
  assert.equal(whyAbsent(s, "as_given"), null);
  assert.match(whyAbsent(s, "relaxed")!, /no relaxed structure.*did not/);
  for (const key of ["density", "volume", "lcd", "pld", "xtb_gap_closed_shell", "relax_volume_change"]) assert.equal(valueOf(s, key, "relaxed"), null, key);
});

test("numbers from another geometry than the one shown are said to be so", () => {
  const g = all.find((x) => x.name === "zn4o_bdc")!.geometries.relaxed!;
  assert.equal(numbersFrom(g, "relaxed").differs, false);
  // Made up: a framework that the relaxation deformed, for which mofsift falls back to the structure as given.
  const deformed: Geometry = { ...g, descriptor_structure: "generated" };
  assert.deepEqual(numbersFrom(deformed, "relaxed"), { words: "the structure as given", differs: true });
});

test("the files with all rows are what the page writes for all rows", () => {
  for (const [file, geometry] of [["table.csv", "as_given"], ["table_relaxed.csv", "relaxed"]] as const)
    assert.equal(readFileSync(at(`public/demo/${file}`), "utf8"), csv(all, geometry, demo.columns), file);
});

test("the CSV keeps the digits, the order, the geometry, the units and the reasons", () => {
  const state = next(all, start, { sort: "pld", descending: true, geometry: "relaxed" });
  const [head, ...lines] = csv(rows(all, state), "relaxed", demo.columns).trim().split("\n");
  assert.ok(lines[0].includes("zn4o_bpdc") && lines[0].includes(",13.7495,") && lines[0].includes(",relaxed,available,relaxed,"));
  assert.ok(head.endsWith("not_calculated_because,units") && lines.every((l) => l.includes("lcd angstrom; pld angstrom")));
  const damaged = lines.at(-1)!;
  assert.ok(damaged.includes("closer than 0.7 A") && damaged.includes(",relaxed,did not pass qc,,53,false,,,,,,,,,did not pass qc,"));
});
