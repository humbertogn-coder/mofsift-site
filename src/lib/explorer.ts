/** The data of the explorer and what can be done to its table. No DOM here, so that it can be tested. */

export type Value = string | number | boolean | null;

export interface Geometry {
  file: string;
  values: Record<string, Value>;
  descriptor_structure: string | null;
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
}

export interface ColumnMeaning {
  stage: string | null;
  unit: string | null;
  description: string | null;
}

export interface Demo {
  schema_version: number;
  origin: string;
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

export interface TableState {
  view: View;
  query: string;
  sort: string | null;
  descending: boolean;
  geometry: GeometryName;
}

export const START: TableState = { view: "all", query: "", sort: null, descending: false, geometry: "as_given" };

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

export function rows(structures: Structure[], state: TableState): Structure[] {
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

function cell(value: Value): string {
  if (value === null) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The rows on the screen as CSV, with the geometry the numbers belong to. A missing value is an empty cell. */
export function csv(shown: Structure[], geometry: GeometryName): string {
  const keys = ["n_atoms", "density", "qc_pass", "lcd", "pld", "accessible_surface_m2_g", "accessible_volume_fraction", "xtb_gap_closed_shell"];
  const head = ["id", "name", "formula", "selected", "reason", "geometry", ...keys];
  const lines = shown.map((s) =>
    [s.id, s.name, s.formula, s.selected, s.reason, s.geometries[geometry] ? geometry : null, ...keys.map((k) => valueOf(s, k, geometry))].map(cell).join(","),
  );
  return [head.join(","), ...lines].join("\n") + "\n";
}
