/** Reading a P1 CIF file and choosing what to draw of a periodic structure. No DOM and no 3D library here. */

export type Vec = [number, number, number];

export interface Crystal {
  /** Cell vectors as rows, in angstrom. */
  cell: [Vec, Vec, Vec];
  atoms: { element: string; frac: Vec }[];
}

export interface DrawnAtom {
  element: string;
  at: Vec;
  bonds: number[];
}

/** Covalent radii in angstrom (B. Cordero et al. 2008), the ones ASE and the checks of mofsift use. */
const RADII: Record<string, number> = { H: 0.31, C: 0.76, N: 0.71, O: 0.66, Zn: 1.22 };
export const radiusOf = (element: string): number => RADII[element] ?? 1.3;

const number = (text: string): number => Number.parseFloat(text.replace(/\(.*\)$/, ""));

export function cellVectors(a: number, b: number, c: number, alpha: number, beta: number, gamma: number): [Vec, Vec, Vec] {
  const [ca, cb, cg] = [alpha, beta, gamma].map((x) => Math.cos((x * Math.PI) / 180));
  const sg = Math.sin((gamma * Math.PI) / 180);
  const cy = (ca - cb * cg) / sg;
  return [
    [a, 0, 0],
    [b * cg, b * sg, 0],
    [c * cb, c * cy, c * Math.sqrt(Math.max(0, 1 - cb * cb - cy * cy))],
  ];
}

/** Cell and atoms of a CIF file without symmetry. The files of the site are written that way. */
export function readCif(text: string): Crystal {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const value = (key: string) => {
    const line = lines.find((l) => l.startsWith(`${key} `));
    if (!line) throw new Error(`the CIF file has no ${key}`);
    return number(line.split(/\s+/)[1]);
  };
  const cell = cellVectors(
    value("_cell_length_a"), value("_cell_length_b"), value("_cell_length_c"),
    value("_cell_angle_alpha"), value("_cell_angle_beta"), value("_cell_angle_gamma"),
  );
  const first = lines.findIndex((line) => line.startsWith("_atom_site_"));
  let row = first;
  while (lines[row]?.startsWith("_atom_site_")) row++;
  const keys = lines.slice(first, row);
  const [e, x, y, z] = ["type_symbol", "fract_x", "fract_y", "fract_z"].map((k) => keys.indexOf(`_atom_site_${k}`));
  if (first < 0 || [e, x, y, z].includes(-1)) throw new Error("the CIF file has no atom list");
  const atoms: Crystal["atoms"] = [];
  for (; row < lines.length && lines[row] && !/^(loop_|_|data_|#)/.test(lines[row]); row++) {
    const parts = lines[row].split(/\s+/);
    atoms.push({ element: parts[e].replace(/[^A-Za-z].*$/, ""), frac: [x, y, z].map((k) => number(parts[k])) as Vec });
  }
  return { cell, atoms };
}

export function countAtoms(crystal: Crystal): Record<string, number> {
  const count: Record<string, number> = {};
  for (const { element } of crystal.atoms) count[element] = (count[element] ?? 0) + 1;
  return count;
}

export const cartesian = ([a, b, c]: [Vec, Vec, Vec], f: Vec): Vec => [
  f[0] * a[0] + f[1] * b[0] + f[2] * c[0],
  f[0] * a[1] + f[1] * b[1] + f[2] * c[1],
  f[0] * a[2] + f[1] * b[2] + f[2] * c[2],
];

/**
 * The atoms to draw for `n` cells along each axis.
 *
 * A cell cuts through molecules, so its atoms alone look like loose pieces of a framework that is whole. The atoms
 * up to `margin` of a cell outside are therefore added, and of these only the ones that are bonded, directly or not,
 * to an atom of the cell. No atom of the cell itself is ever left out.
 */
export function drawn(crystal: Crystal, n: number, bondFactor: number, margin = 0.2): DrawnAtom[] {
  const atoms: (DrawnAtom & { inside: boolean })[] = [];
  for (let i = -1; i <= n; i++)
    for (let j = -1; j <= n; j++)
      for (let k = -1; k <= n; k++)
        for (const { element, frac } of crystal.atoms) {
          const f = [frac[0] - Math.floor(frac[0]) + i, frac[1] - Math.floor(frac[1]) + j, frac[2] - Math.floor(frac[2]) + k] as Vec;
          if (f.some((x) => x < -margin || x > n + margin)) continue;
          atoms.push({ element, at: cartesian(crystal.cell, f), bonds: [], inside: f.every((x) => x >= 0 && x < n) });
        }
  // Neighbours by boxes of 3 angstrom, so that the work grows with the number of atoms and not with its square.
  const size = 3.2;
  const boxes = new Map<string, number[]>();
  const box = (p: Vec) => p.map((x) => Math.floor(x / size));
  atoms.forEach((atom, i) => {
    const key = box(atom.at).join();
    boxes.set(key, [...(boxes.get(key) ?? []), i]);
  });
  atoms.forEach((atom, i) => {
    const [x, y, z] = box(atom.at);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of boxes.get([x + dx, y + dy, z + dz].join()) ?? []) {
            if (j <= i) continue;
            const other = atoms[j];
            const limit = bondFactor * (radiusOf(atom.element) + radiusOf(other.element));
            if (distance(atom.at, other.at) < limit) {
              atom.bonds.push(j);
              other.bonds.push(i);
            }
          }
  });
  const piece = new Array<number>(atoms.length).fill(-1);
  let pieces = 0;
  atoms.forEach((_, start) => {
    if (piece[start] >= 0) return;
    const queue = [start];
    piece[start] = pieces;
    for (let q = 0; q < queue.length; q++)
      for (const next of atoms[queue[q]].bonds)
        if (piece[next] < 0) {
          piece[next] = pieces;
          queue.push(next);
        }
    pieces++;
  });
  // In a framework that is whole there is one such piece; in one that is broken there are several.
  const wanted = new Set(piece.filter((_, i) => atoms[i].inside));
  const kept = piece.map((p) => wanted.has(p));
  const index = new Map<number, number>();
  atoms.forEach((_, i) => kept[i] && index.set(i, index.size));
  return atoms.filter((_, i) => kept[i]).map(({ element, at, bonds }) => ({ element, at, bonds: bonds.filter((b) => index.has(b)).map((b) => index.get(b)!) }));
}

export const distance = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Pairs of drawn atoms closer than a limit: what the check on distances complains about. */
export function clashes(atoms: DrawnAtom[], limit: number): { at: Vec; distance: number }[] {
  const found: { at: Vec; distance: number }[] = [];
  atoms.forEach((atom, i) => {
    for (const j of atom.bonds) {
      if (j <= i) continue;
      const d = distance(atom.at, atoms[j].at);
      if (d < limit) found.push({ at: atom.at.map((x, k) => (x + atoms[j].at[k]) / 2) as Vec, distance: d });
    }
  });
  return found;
}
