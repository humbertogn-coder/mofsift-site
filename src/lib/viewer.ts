/**
 * The 3D view of a CIF file. 3Dmol.js is loaded when this module is asked to show something, and not before.
 * A CIF file holds atoms and a cell. Bonds are inferred from distances, with the rule of the checks of mofsift.
 */
import type { GLViewer } from "3dmol";
import { cartesian, clashes, countAtoms, drawn, readCif, type Vec } from "./crystal.ts";

export interface Handle {
  /** Draws the file and returns the number of pairs of atoms closer than `tooClose`. */
  show(cif: string, cells: 1 | 2, bondFactor: number, tooClose: number): number;
  reset(): void;
  zoom(factor: number): void;
  turn(degrees: number, axis: "x" | "y"): void;
  counts(): Record<string, number>;
}

export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Zn, O, N, C, H: the colours of the legend are the ones given to the atoms. */
export const COLOURS: Record<string, string> = { Zn: "#6f7bb5", O: "#d1452f", N: "#2f5fd0", C: "#5c6670", H: "#c9d1d6" };
const OTHER = "#b08a3c";
export const colourOf = (element: string): string => COLOURS[element] ?? OTHER;

const point = ([x, y, z]: Vec) => ({ x, y, z });

export async function open(element: HTMLElement): Promise<Handle> {
  const $3Dmol = await import("3dmol");
  const viewer: GLViewer = $3Dmol.createViewer(element, { backgroundColor: "#ffffff", antialias: true });
  let counted: Record<string, number> = {};
  const home = () => {
    viewer.resize();
    viewer.setView([0, 0, 0, 0, 0, 0, 0, 1]);
    viewer.zoomTo();
    viewer.rotate(-62, "x");
    viewer.rotate(24, "y");
    viewer.rotate(4, "z");
    viewer.zoom(0.86);
    viewer.render();
  };
  return {
    show(cif, cells, bondFactor, tooClose) {
      viewer.removeAllModels();
      viewer.removeAllShapes();
      viewer.removeAllLabels();
      const crystal = readCif(cif);
      counted = countAtoms(crystal);
      const atoms = drawn(crystal, cells, bondFactor);
      viewer.addModel().addAtoms(
        atoms.map((atom, i) => ({ elem: atom.element, ...point(atom.at), serial: i, bonds: atom.bonds, bondOrder: atom.bonds.map(() => 1) })),
      );
      const colorfunc = (atom: { elem?: string }) => colourOf(atom.elem ?? "");
      viewer.setStyle({}, { stick: { radius: 0.14, colorfunc }, sphere: { scale: 0.24, colorfunc } });
      const corner = (i: number, j: number, k: number) => point(cartesian(crystal.cell, [i, j, k]));
      for (const [a, b] of [[0, 1], [0, 0], [1, 0], [1, 1]]) {
        for (const [from, to] of [[corner(0, a, b), corner(1, a, b)], [corner(a, 0, b), corner(a, 1, b)], [corner(a, b, 0), corner(a, b, 1)]]) {
          viewer.addCylinder({ start: from, end: to, radius: 0.05, color: "#0f5e6b", fromCap: 1, toCap: 1 });
        }
      }
      const close = clashes(atoms, tooClose);
      for (const { at } of close) viewer.addSphere({ center: point(at), radius: 1.3, color: "#ff8a00", opacity: 0.6 });
      home();
      return close.length;
    },
    reset: home,
    zoom(factor) {
      viewer.zoom(factor);
      viewer.render();
    },
    turn(degrees, axis) {
      viewer.rotate(degrees, axis);
      viewer.render();
    },
    counts: () => ({ ...counted }),
  };
}
