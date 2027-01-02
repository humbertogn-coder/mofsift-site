/** The data of the explorer and what can be done to its table. No DOM here, so that it can be tested. */

export type Value = string | number | boolean | null;

export interface Geometry {
  file: string;
  sha256: string;
  values: Record<string, Value>;
  /** The structure that pores and xTB levels were calculated on, in the word of mofsift: "generated" is the one as given. */
  descriptor_structure: string | null;
  /** Why pores and xTB levels are missing, or null. */
  not_calculated: string | null;
  cell: number[];
  elements: Record<string, number>;
  relaxation?: Record<string, Value>;
}

export interface Structure {
  id: string;
  name: string;
  formula: string;
  selected: boolean;
  reason: string | null;
  not_satisfied: string | null;
  checks: Record<string, Value>;
  geometries: { as_given: Geometry; relaxed?: Geometry };
  /** Why a geometry does not exist, in the words of mofsift. */
  absent: { relaxed?: string };
}

export interface Recipe {
  file: string;
  zip: string;
  title: string;
  geometry: GeometryName;
  extras: string;
  reproduces: string;
  needs: string;
  time: string;
  structures: number;
  selected: number;
}

export interface ColumnMeaning {
  stage: string | null;
  unit: string | null;
  description: string | null;
}

export interface Demo {
  schema_version: number;
  origin: string;
  source: { commit: string; commit_date: string; files_compared: number; made_on: string; python: string; system: string };
  recipes: Recipe[];
  versions: Record<string, string>;
  printed: string;
  summary: string;
  script: string;
  columns: Record<string, ColumnMeaning>;
  settings: Record<string, string | number>;
  structures: Structure[];
}

export type View = "all" | "selected" | "excluded";
export type GeometryName = "as_given" | "relaxed";

/** Everything the page shows follows from this: table, panel, 3D view, links and address. */
export interface State {
  view: View;
  query: string;
  sort: string | null;
  descending: boolean;
  geometry: GeometryName;
  /** ID of the structure in the panel. Always a visible row, or null when no row is visible. */
  selected: string | null;
}

export const START: State = { view: "all", query: "", sort: null, descending: false, geometry: "as_given", selected: null };
/** The structure that the page opens with. */
export const FIRST = "zn4o_bdc";
export const GEOMETRY_WORDS: Record<GeometryName, string> = { as_given: "as given", relaxed: "relaxed with CHGNet" };

export const COLUMNS: { key: string; label: string }[] = [
  { key: "n_atoms", label: "Atoms" },
  { key: "density", label: "Density" },
  { key: "lcd", label: "LCD" },
  { key: "pld", label: "PLD" },
  { key: "xtb_gap_closed_shell", label: "xTB gap" },
];

const UNITS: Record<string, string> = {
  angstrom: "Å",
  angstrom3: "Å³",
  "g/cm3": "g/cm³",
  "m2/g": "m²/g",
  percent: "%",
  degree: "°",
};
export const unitOf = (unit: string | null | undefined): string => (unit ? (UNITS[unit] ?? unit) : "");

/** A value of a structure for one of its two geometries. The checks belong to the file and do not change with it. */
export function valueOf(s: Structure, key: string, geometry: GeometryName): Value {
  if (key in s.checks) return s.checks[key];
  const g = s.geometries[geometry];
  return g?.values[key] ?? g?.relaxation?.[key] ?? null;
}

/** Null is "not calculated" and is written as such; zero is a number. */
export function show(value: Value, digits = 3): string {
  if (value === null || value === undefined) return "not calculated";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(digits);
  return value;
}

export function rows(structures: Structure[], state: State): Structure[] {
  const query = state.query.trim().toLowerCase();
  const kept = structures.filter(
    (s) =>
      (state.view === "all" || s.selected === (state.view === "selected")) &&
      (!query || [s.name, s.formula, s.id].some((text) => text.toLowerCase().includes(query))),
  );
  if (!state.sort) return kept;
  const key = state.sort;
  const sign = state.descending ? -1 : 1;
  return [...kept].sort((a, b) => {
    const [x, y] = [valueOf(a, key, state.geometry), valueOf(b, key, state.geometry)];
    // Rows without a value stay at the end in both directions: missing is neither small nor large.
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sign * (Number(x) - Number(y));
  });
}

/** The state after a change. A structure that is still visible stays selected; else the first visible one is, or none. */
export function next(structures: Structure[], state: State, change: Partial<State>): State {
  const wanted = { ...state, ...change };
  const visible = rows(structures, wanted);
  const selected = visible.some((s) => s.id === wanted.selected) ? wanted.selected : (visible[0]?.id ?? null);
  return { ...wanted, selected };
}

/** Back to the first view. The structure stays; when there is none, it is the one the page opens with. */
export function reset(structures: Structure[], state: State): State {
  const first = structures.find((s) => s.name === FIRST) ?? structures[0];
  return next(structures, START, { selected: state.selected ?? first?.id ?? null });
}

/** `#msf-...` or `#msf-...&geometry=relaxed`; empty when nothing is selected. */
export function address(state: State): string {
  if (!state.selected) return "";
  return `#${state.selected}${state.geometry === "relaxed" ? "&geometry=relaxed" : ""}`;
}

/** The state that an address asks for, and the ID when no structure has it. Rows that hide the structure are brought back. */
export function fromAddress(structures: Structure[], state: State, hash: string): { state: State; unknown: string | null } {
  const [id, ...rest] = hash.replace(/^#/, "").split("&");
  if (!id) return { state: reset(structures, state), unknown: null };
  const geometry: GeometryName = rest.includes("geometry=relaxed") ? "relaxed" : "as_given";
  if (!structures.some((s) => s.id === id)) return { state: reset(structures, { ...state, selected: null }), unknown: id };
  const visible = rows(structures, state).some((s) => s.id === id);
  return { state: next(structures, visible ? state : { ...START }, { selected: id, geometry }), unknown: null };
}

/** The sentence above the table: rows on the screen, rows of the category, and all rows are three different numbers. */
export function caption(structures: Structure[], state: State): string {
  const all = structures.length;
  const kind = state.view === "all" ? "" : `${state.view} `;
  const shown = rows(structures, state).length;
  const of = rows(structures, { ...state, query: "" }).length;
  const word = (n: number) => (n === 1 ? "structure" : "structures");
  const query = state.query.trim();
  const numbers = `Numbers for the structure ${GEOMETRY_WORDS[state.geometry]}.`;
  if (query) {
    const total = state.view === "all" ? "" : `, ${all} in total`;
    return `Showing ${shown} of ${of} ${kind}${word(of)} for the search “${query}”${total}. ${numbers}`;
  }
  return state.view === "all" ? `Showing all ${all} structures. ${numbers}` : `Showing ${shown} ${kind}${word(shown)} out of ${all} total. ${numbers}`;
}

/** Why there is nothing to show for a structure in a geometry, in a sentence; null when there is something. */
export function whyAbsent(s: Structure, geometry: GeometryName): string | null {
  if (s.geometries[geometry]) return null;
  const reason = s.absent.relaxed;
  if (reason === "did not pass qc") return "There is no relaxed structure: mofsift relaxes only structures that pass the structural checks, and this one did not.";
  return `There is no relaxed structure${reason ? `: ${reason}` : ""}.`;
}

/**
 * Which structure the pores and the xTB levels belong to. mofsift falls back to the structure as given when a relaxation
 * changed a framework too much, and the CIF on the screen is then not the one behind the numbers.
 */
export function numbersFrom(g: Geometry, geometry: GeometryName): { words: string; differs: boolean } {
  if (g.descriptor_structure === null) return { words: g.not_calculated ?? "not calculated", differs: false };
  const used: GeometryName = g.descriptor_structure === "relaxed" ? "relaxed" : "as_given";
  return { words: `the structure ${GEOMETRY_WORDS[used]}`, differs: used !== geometry };
}

/** The exercise of the examples page: the structures that pass `qc_pass == True` and `pld >= least` in a geometry. */
export function porePass(structures: Structure[], geometry: GeometryName, least: number): Structure[] {
  return structures.filter((s) => s.selected && Number(valueOf(s, "pld", geometry) ?? -Infinity) >= least);
}

export const CSV_NUMBERS = ["n_atoms", "qc_pass", "density", "volume", "lcd", "pld", "accessible_surface_m2_g", "accessible_volume_fraction", "xtb_gap_closed_shell", "xtb_reliability"];

function cell(value: Value | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Rows as CSV: the numbers as mofsift wrote them, the geometry they belong to, why a row was left out and why a number is
 * missing, and the units. A missing value is an empty cell. `scripts/build_demo.py` writes the files for all rows the same way.
 */
export function csv(shown: Structure[], geometry: GeometryName, columns: Record<string, ColumnMeaning>): string {
  const units = CSV_NUMBERS.filter((k) => columns[k]?.unit).map((k) => `${k} ${columns[k].unit}`).join("; ");
  const head = ["id", "name", "formula", "selected", "excluded_because", "geometry", "geometry_status", "descriptor_structure", ...CSV_NUMBERS, "not_calculated_because", "units"];
  const lines = shown.map((s) => {
    const g = s.geometries[geometry];
    const about = [s.id, s.name, s.formula, s.selected, s.reason, geometry, g ? "available" : (s.absent.relaxed ?? "absent"), g?.descriptor_structure];
    return [...about, ...CSV_NUMBERS.map((k) => valueOf(s, k, geometry)), g ? g.not_calculated : s.absent.relaxed, units].map(cell).join(",");
  });
  return [head.join(","), ...lines].join("\n") + "\n";
}
