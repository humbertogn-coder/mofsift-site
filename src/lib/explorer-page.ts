/** The explorer in the browser: the table, the details of one structure, and the 3D view when WebGL is there. */
import { COLUMNS, START, csv, rows, show, unitOf, valueOf, type Demo, type GeometryName, type Structure, type TableState, type View } from "./explorer.ts";
import { colourOf, hasWebGL, open, type Handle } from "./viewer.ts";

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const make = (tag: string, text = "", className = "") => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};

const demo: Demo = await fetch("/demo.json").then((r) => r.json());
let state: TableState = { ...START };
let current: Structure = demo.structures.find((s) => s.id === location.hash.slice(1)) ?? demo.structures.find((s) => s.name === "zn4o_bdc")!;
let shape: GeometryName = "as_given";
let cells: 1 | 2 = 1;
let viewer: Handle | null = null;
let viewerFailed = !hasWebGL();
let request = 0;

const GEOMETRY_WORDS: Record<GeometryName, string> = { as_given: "as given", relaxed: "relaxed with CHGNet" };

function drawHead() {
  for (const { key, label } of COLUMNS) {
    const th = $<HTMLTableCellElement>(`th[data-key="${key}"]`);
    let button = th.querySelector("button");
    if (!button) {
      const unit = th.querySelector("small");
      button = make("button") as HTMLButtonElement;
      button.type = "button";
      th.replaceChildren(button, ...(unit ? [unit] : []));
      button.addEventListener("click", () => {
        state = { ...state, sort: key, descending: state.sort === key ? !state.descending : false };
        drawTable();
      });
    }
    const active = state.sort === key;
    button.textContent = label + (active ? (state.descending ? " ↓" : " ↑") : "");
    if (active) th.setAttribute("aria-sort", state.descending ? "descending" : "ascending");
    else th.removeAttribute("aria-sort");
  }
}

function drawTable() {
  drawHead();
  const shown = rows(demo.structures, state);
  const body = $("#rows");
  body.replaceChildren(
    ...shown.map((s) => {
      const tr = make("tr");
      tr.dataset.id = s.id;
      tr.setAttribute("aria-selected", String(s.id === current.id));
      const name = make("td");
      const pick = make("button", s.name, "pick") as HTMLButtonElement;
      pick.type = "button";
      pick.addEventListener("click", () => choose(s));
      name.append(pick, make("br"), make("small", s.formula));
      if (s.reason) name.append(make("br"), make("small", s.reason));
      const result = make("td");
      result.dataset.label = "Result";
      result.append(make("span", s.selected ? "✓ selected" : "✕ excluded", `status ${s.selected ? "yes" : "no"}`));
      tr.append(name, result);
      for (const { key, label } of COLUMNS) {
        const value = valueOf(s, key, state.geometry);
        const td = make("td", show(value, 2), value === null ? "num none" : "num");
        const unit = unitOf(demo.columns[key]?.unit);
        td.dataset.label = unit ? `${label}, ${unit}` : label;
        tr.append(td);
      }
      return tr;
    }),
  );
  const what = state.view === "all" ? "structures" : `${state.view} structures`;
  $("#caption").textContent = `${shown.length} of ${demo.structures.length} ${what}, numbers for the structure ${GEOMETRY_WORDS[state.geometry]}.`;
  $("#empty").hidden = shown.length > 0;
  const button = $<HTMLButtonElement>("#csv");
  button.disabled = shown.length === 0;
  button.textContent = `Download ${shown.length === 1 ? "this row" : `these ${shown.length} rows`} (CSV)`;
}

function fact(list: HTMLElement, term: string, value: string, note = "") {
  const dd = make("dd", value);
  if (note) dd.append(make("small", note));
  list.append(make("dt", term), dd);
}

function drawDetails() {
  const s = current;
  const g = s.geometries[shape] ?? s.geometries.as_given;
  const box = $("#details");
  const title = make("h2", s.name);
  title.id = "name";
  const status = make("p", "", `status ${s.selected ? "yes" : "no"}`);
  status.textContent = s.selected ? "✓ selected: passed the structural checks" : `✕ excluded by ${s.not_satisfied}`;
  box.replaceChildren(title, status);
  if (s.reason) {
    const note = make("p", "", "note warn");
    note.append("Why: ", make("code", s.reason));
    box.append(note);
  }

  const choice = make("fieldset", "", "segments") as HTMLFieldSetElement;
  choice.append(make("legend", "Structure"));
  for (const name of ["as_given", "relaxed"] as const) {
    const label = make("label");
    const input = make("input") as HTMLInputElement;
    input.type = "radio";
    input.name = "shape";
    input.value = name;
    input.checked = name === shape;
    input.disabled = !s.geometries[name];
    input.addEventListener("change", () => {
      shape = name;
      drawDetails();
      void drawStructure();
      $<HTMLInputElement>(`input[name="shape"][value="${name}"]`).focus();
    });
    label.append(input, make("span", name === "relaxed" && !s.geometries.relaxed ? "not relaxed" : GEOMETRY_WORDS[name]));
    choice.append(label);
  }
  box.append(choice);

  const legend = make("ul", "", "legend");
  for (const [element, n] of Object.entries(g.elements)) {
    const item = make("li");
    const dot = make("i");
    dot.style.background = colourOf(element);
    item.append(dot, `${element} ${n}`);
    legend.append(item);
  }
  box.append(legend);

  const list = make("dl", "", "facts");
  const unit = (key: string) => (unitOf(demo.columns[key]?.unit) ? ` ${unitOf(demo.columns[key]?.unit)}` : "");
  const number = (key: string, digits = 2) => {
    const value = valueOf(s, key, shape);
    return value === null ? show(null) : show(value, digits) + unit(key);
  };
  const v = demo.versions;
  fact(list, "Formula", s.formula, `${show(s.checks.n_atoms)} atoms in the cell`);
  const [a, b, c, alpha, beta, gamma] = g.cell;
  fact(list, "Cell", `${a.toFixed(2)}, ${b.toFixed(2)}, ${c.toFixed(2)} Å`, `${alpha.toFixed(1)}, ${beta.toFixed(1)}, ${gamma.toFixed(1)}°`);
  fact(list, "Density", number("density", 3));
  fact(list, "Periodic in", String(s.checks.qc_dimensionality ?? show(null)), "bonded network, from covalent radii; for the structure as given");
  fact(list, "Largest cavity (LCD)", number("lcd"), `Zeo++ (pyzeo ${v.pyzeo ?? ""})`);
  fact(list, "Pore limit (PLD)", number("pld"), "largest sphere that can pass");
  fact(list, "Accessible surface", number("accessible_surface_m2_g", 0), `probe radius ${demo.settings.probe_radius} Å`);
  fact(list, "xTB gap", number("xtb_gap_closed_shell"), `${demo.settings.xtb_method} (tblite ${v.tblite ?? ""}); a proxy, not a measured gap`);
  if (shape === "relaxed" && g.relaxation) {
    fact(list, "Volume change", number("relax_volume_change"), `CHGNet; ${g.relaxation.relax_converged ? "converged" : "not converged"} in ${show(g.relaxation.relax_n_steps)} steps`);
  }
  fact(list, "ID", s.id);
  box.append(list);
  const links = make("p", "", "actions");
  const cif = make("a", `CIF, ${GEOMETRY_WORDS[shape]}`, "button quiet small") as HTMLAnchorElement;
  cif.href = `/demo/cif/${g.file}`;
  cif.download = g.file;
  links.append(cif);
  box.append(links);
}

async function drawStructure() {
  const mine = ++request;
  const g = current.geometries[shape] ?? current.geometries.as_given;
  const still = $<HTMLImageElement>("#still");
  const stem = g.file.replace(/\.cif$/, "");
  still.src = `/demo/png/${stem}.png`;
  still.alt = `Still picture of ${current.name}, ${GEOMETRY_WORDS[shape]}`;
  const message = $("#message");
  if (viewerFailed) {
    message.textContent = "This browser shows no 3D graphics (WebGL). The picture, the table and the CIF file are complete.";
    return;
  }
  try {
    if (!viewer) message.textContent = "Loading the 3D view …";
    const cif = await fetch(`/demo/cif/${g.file}`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
    const box = $("#viewer");
    box.hidden = false;
    viewer ??= await open(box);
    if (mine !== request) return;
    const close = viewer.show(cif, cells, Number(demo.settings.bond_factor), Number(demo.settings.min_distance));
    still.hidden = true;
    $("#tools").hidden = false;
    message.textContent = close
      ? `Orange: atoms closer than ${demo.settings.min_distance} Å. Drag to turn, scroll to zoom.`
      : "Bonds are inferred from distances. Drag to turn, scroll to zoom.";
    $("#stage").dataset.shown = g.file;
    $("#stage").dataset.atoms = JSON.stringify(viewer.counts());
  } catch {
    viewerFailed = true;
    still.hidden = false;
    $("#viewer").hidden = true;
    message.textContent = "The 3D view could not be started. The picture, the table and the CIF file are complete.";
  }
}

function choose(s: Structure) {
  current = s;
  if (!s.geometries[shape]) shape = "as_given";
  history.replaceState(null, "", `#${s.id}`);
  drawTable();
  drawDetails();
  void drawStructure();
  $<HTMLButtonElement>(`tr[data-id="${s.id}"] .pick`).focus();
  if (matchMedia("(max-width: 60rem)").matches) $(".panel").scrollIntoView({ block: "start" });
}

function reset() {
  state = { ...START };
  $<HTMLFormElement>("#controls").reset();
  drawTable();
}

const controls = $<HTMLFormElement>("#controls");
controls.hidden = false;
controls.addEventListener("submit", (event) => event.preventDefault());
controls.addEventListener("change", () => {
  const data = new FormData(controls);
  state = { ...state, view: data.get("view") as View, geometry: data.get("numbers") as GeometryName };
  drawTable();
});
$("#filter").addEventListener("input", (event) => {
  state = { ...state, query: (event.target as HTMLInputElement).value };
  drawTable();
});
$("#clear").addEventListener("click", reset);
$("#clear-empty").addEventListener("click", reset);
$("#csv").hidden = false;
$("#csv").addEventListener("click", () => {
  const text = csv(rows(demo.structures, state), state.geometry);
  const link = make("a") as HTMLAnchorElement;
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  link.download = `mofsift_examples_${state.view}_${state.geometry}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
});
$("#tools").addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!button || !viewer) return;
  const action = button.dataset.do;
  if (action === "in") viewer.zoom(1.25);
  if (action === "out") viewer.zoom(0.8);
  if (action === "left") viewer.turn(-20, "y");
  if (action === "right") viewer.turn(20, "y");
  if (action === "reset") viewer.reset();
  if (action === "cells") {
    cells = cells === 2 ? 1 : 2;
    button.setAttribute("aria-pressed", String(cells === 2));
    void drawStructure();
  }
});

drawTable();
drawDetails();
void drawStructure();
export {};
