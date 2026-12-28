import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
const data = read("src/data/benchmarks.json");
const docs = read("src/data/docs-source.json");

test("documentation and numbers come from the same commit", () => assert.equal(data.commit, docs.commit));

test("the counts add up", () => {
  const p = data.population;
  assert.equal(p.labels + p.structural + p.electronic + p.walltime, p.frameworks);
  assert.equal(data.relaxation.by_node.reduce((n: number, x: { n: number }) => n + x.n, 0), p.labels);
  assert.equal(data.xtb.closed.dft.n + data.xtb.open.dft.n, p.labels);
  assert.equal(data.collapses.n, p.structural);
});

test("the sentences of the page hold for the numbers", () => {
  const row = (name: string) => data.relaxation.rows.find((r: { name: string }) => r.name.startsWith(name));
  const [low, high] = row("Pore limit").interval_nodes;
  assert.ok(low < 0 && high > 0, "the page says that the PLD does not improve in general");
  assert.ok(row("Largest cavity").interval_nodes[1] < 0);
  for (const node of data.relaxation.by_node) assert.equal(node.after > node.before, node.key.startsWith("bcu"), node.key);
  assert.equal(data.collapses.k, 0);
  assert.ok(data.xtb.closed.dft.spearman > 0.8 && Math.abs(data.xtb.open.dft.spearman) < 0.3);
  assert.ok(data.selection.in_batch < data.selection.expected);
});
