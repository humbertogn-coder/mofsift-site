/**
 * The numbers of /benchmarks/, taken from the result files of one commit of mofsift. None is typed here.
 *
 *     node scripts/build-benchmarks.ts --source ../mofsift --rev HEAD
 *
 * Every entry says what was counted, how many there were, in which unit, how the error is defined, and which file
 * holds the evidence. `dataset` names the source of the DFT values.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { source: { type: "string", default: "../mofsift" }, rev: { type: "string", default: "HEAD" } } });
const git = (...args: string[]) => execFileSync("git", ["-C", values.source!, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
const commit = git("rev-parse", `${values.rev}^{commit}`).trim();
const read = (path: string) => JSON.parse(git("show", `${commit}:${path}`));

const VALUE = "docs/data/relaxation_value_mof45.json";
const RAW = "docs/data/raw_outputs_mof45.json";
const SELECT = "docs/data/selection_retrospective_mof45.json";
const value = read(VALUE);
const raw = read(RAW);
const retrospective = read(SELECT);
const test = retrospective.prospective_test_of_the_study["gap_below_0.5_eV"];
const chosen = retrospective.strategies_within_caps.acquisition;
const manifest = read("benchmarks/mof45/manifest.json");

const NODES: Record<string, string> = {
  "pcu__Zn-N16": "Zn4O, pcu",
  "cds__Cu-N409": "Cu2 paddlewheel, cds",
  "cds__Fe-N355": "Fe2 paddlewheel, cds",
  "cds__Co-N317": "Co2 paddlewheel, cds",
  "bcu__Fe-N350": "Fe4 cluster, bcu",
  "bcu__Co-N35": "Co4 cluster, bcu",
};
const by = value.volume_error_pct.by_node_after_seeing_the_data;
const geometry = { ...value.geometry_against_dft, ...value.descriptors_against_the_same_at_the_dft_geometry, volume: value.volume_error_pct.all_labels };
const row = (key: string, name: string, unit: string, digits: number) => {
  const g = geometry[key];
  return {
    name, unit, digits, n: g.n_pairs, nodes: g.n_nodes, before: g.mae_before, after: g.mae_after, change: g.mean_change,
    interval_frameworks: g.mean_change_ci95, interval_nodes: g.mean_change_ci95_by_node, closer: g.n_closer_after,
  };
};
const gaps = value.xtb_gap_against_the_dft_gap;
const gap = (g: { n_pairs: number; mae_eV: number; spearman: number }) => ({ n: g.n_pairs, mae: g.mae_eV, spearman: g.spearman });

const out = {
  commit,
  dataset: "Zenodo 10.5281/zenodo.25618593 (CC BY 4.0) and the tables of MOF_3D_Generator (CC BY 4.0)",
  method: "VASP 6.3.2, PBE-D3(BJ), 520 eV, no Hubbard U",
  population: {
    frameworks: value.population.frameworks,
    labels: value.population.by_class.accepted,
    structural: value.population.by_class.structural,
    electronic: value.population.by_class.electronic,
    walltime: value.population.by_class.walltime_or_budget,
    further_spin_runs: manifest.counts.spin_sensitivity_runs,
    labels_from_a_further_run: manifest.counts.labels_from_sibling_run,
    evidence: "benchmarks/mof45/manifest.json",
  },
  reading: {
    decisions: raw.labels.decision,
    labels: raw.labels.label_gap,
    exclusion_class: raw.labels.exclusion_class,
    evidence: RAW,
  },
  relaxation: {
    definition: "mean absolute error against the DFT geometry of the same framework",
    model: "CHGNet 0.3.0 (chgnet 0.4.2), FIRE, 0.05 eV/angstrom, atoms and cell",
    rows: [
      row("volume", "Cell volume", "%", 2),
      row("rmsd", "Displacement of the atoms (RMS)", "Å", 3),
      row("metal_bond_error", "Bonds of the metal", "Å", 3),
      row("organic_bond_error", "Bonds of C, N and O", "Å", 3),
      row("lcd", "Largest cavity (LCD)", "Å", 2),
      row("pld", "Pore limit (PLD)", "Å", 2),
    ],
    by_node: Object.entries(NODES).map(([key, name]) => ({
      key, name, n: by[key].n_pairs, before: by[key].mean_abs_errors[0], after: by[key].mean_abs_errors[1],
    })),
    evidence: VALUE,
  },
  collapses: { ...value.structural_failures.flagged.relax_pass_false, evidence: VALUE },
  xtb: {
    closed: { as_assembled: gap(gaps.closed_shell.high_spin_as_assembled), relaxed: gap(gaps.closed_shell.high_spin_relaxed), dft: gap(gaps.closed_shell.high_spin_dft_geometry) },
    open: { as_assembled: gap(gaps.open_shell.high_spin_as_assembled), relaxed: gap(gaps.open_shell.high_spin_relaxed), dft: gap(gaps.open_shell.high_spin_dft_geometry) },
    evidence: VALUE,
  },
  selection: {
    chosen: chosen.batch.length,
    eligible: retrospective.pool.frameworks,
    limit_eV: 0.5,
    in_batch: test.in_selected_batch,
    expected: test.expected_at_random,
    probability: test.probability_random_at_least_as_many,
    evidence: SELECT,
  },
};
writeFileSync(new URL("../src/data/benchmarks.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(`numbers of commit ${commit.slice(0, 12)}`);
