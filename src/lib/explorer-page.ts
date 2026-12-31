/**
 * The explorer in the browser. There is one state (see `State`); every change goes through `change`, and `render` draws the
 * table, the panel, the links, the address and the 3D view from it. No part keeps a choice of its own.
 */
import {
  COLUMNS, GEOMETRY_WORDS, START, address, caption, csv, fromAddress, next, numbersFrom, reset, rows, show, unitOf, valueOf, whyAbsent,
  type Demo, type GeometryName, type State, type Structure, type View,
} from "./explorer.ts";
import { colourOf, hasWebGL, open, type Handle } from "./viewer.ts";

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const make = (tag: string, text = "", className = "") => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};
/** Elements that are drawn again carry a key, so that the keyboard keeps its place. */
const keyed = <T extends HTMLElement>(node: T, key: string): T => {
  node.dataset.key = key;
  return node;
};

const demo: Demo = await fetch("/demo.json").then((r) => r.json());
const asked = fromAddress(demo.structures, START, location.hash);
let state: State = asked.state;
let cells: 1 | 2 = 1;

const selected = (): Structure | null => demo.structures.find((s) => s.id === state.selected) ?? null;

function drawHead() {
  for (const { key, label } of COLUMNS) {
    const th = $<HTMLTableCellElement>(`th[data-key="${key}"]`);
    let button = th.querySelector("button");
    if (!button) {
      const unit = th.querySelector("small");
      button = make("button") as HTMLButtonElement;
      button.type = "button";
      th.replaceChildren(button, ...(unit ? [unit] : []));
      button.addEventListener("click", () => change({ sort: key, descending: state.sort === key ? !state.descending : false }));
    }
    const active = state.sort === key;
    button.textContent = label + (active ? (state.descending ? " ↓" : " ↑") : "");
    if (active) th.setAttribute("aria-sort", state.descending ? "descending" : "ascending");
    else th.removeAttribute("aria-sort");
  }
}

function drawTable(shown: Structure[]) {
  drawHead();
  $("#rows").replaceChildren(
    ...shown.map((s) => {
      const tr = make("tr");
      tr.dataset.id = s.id;
      tr.setAttribute("aria-selected", String(s.id === state.selected));
      const name = make("td");
      const pick = keyed(make("button", s.name, "pick") as HTMLButtonElement, `pick ${s.id}`);
      pick.type = "button";
      pick.addEventListener("click", () => {
        change({ selected: s.id });
        if (matchMedia("(max-width: 60rem)").matches) $(".panel").scrollIntoView({ block: "start" });
      });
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
  $("#caption").textContent = caption(demo.structures, state);
  $("#empty").hidden = shown.length > 0;
}

function drawControls() {
  $<HTMLInputElement>(`#controls input[name="view"][value="${state.view}"]`).checked = true;
  $<HTMLInputElement>(`#controls input[name="numbers"][value="${state.geometry}"]`).checked = true;
  const filter = $<HTMLInputElement>("#filter");
  if (filter.value !== state.query) filter.value = state.query;
}

function drawDownloads(shown: Structure[]) {
  const words = GEOMETRY_WORDS[state.geometry];
  const button = $<HTMLButtonElement>("#csv");
  button.disabled = shown.length === 0;
  button.textContent = shown.length ? `CSV of the ${shown.length === 1 ? "visible row" : `${shown.length} visible rows`}, ${words}` : "CSV: no visible row";
  const recipe = demo.recipes.findLast((r) => r.geometry === state.geometry)!;
  const script = $<HTMLAnchorElement>("#recipe");
  script.href = `/recipes/${recipe.file}`;
  script.textContent = `Recipe for these numbers: ${recipe.file}`;
  const zip = $<HTMLAnchorElement>("#recipe-zip");
  zip.href = `/demo/${recipe.zip}`;
  zip.textContent = `What that recipe wrote, all ${recipe.structures} structures, ${words} (ZIP)`;
}

function fact(list: HTMLElement, term: string, value: string, note = "") {
  const dd = make("dd", value);
  if (note) dd.append(make("small", note));
  list.append(make("dt", term), dd);
}

function drawDetails() {
  const s = selected();
  const box = $("#details");
  const title = make("h2", s?.name ?? "No structure");
  title.id = "name";
  if (!s) {
    box.replaceChildren(title, make("p", "No row is visible, so there is nothing to show here. Change the filter, or reset it."));
    return;
  }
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
    const input = keyed(make("input") as HTMLInputElement, `shape ${name}`);
    input.type = "radio";
    input.name = "shape";
    input.value = name;
    input.checked = name === state.geometry;
    input.addEventListener("change", () => change({ geometry: name }, `shape ${name}`));
    label.append(input, make("span", GEOMETRY_WORDS[name]));
    choice.append(label);
  }
  box.append(choice);

  const g = s.geometries[state.geometry];
  const list = make("dl", "", "facts");
  const links = make("p", "", "actions");
  fact(list, "Formula", s.formula, `${show(s.checks.n_atoms)} atoms in the cell`);
  if (!g) {
    box.append(make("p", whyAbsent(s, state.geometry)!, "note warn"));
    fact(list, "Numbers", show(null), "none exists for a relaxed structure");
    fact(list, "ID", s.id);
    const none = make("button", `CIF, ${GEOMETRY_WORDS[state.geometry]}: none`, "button quiet small") as HTMLButtonElement;
    none.type = "button";
    none.disabled = true;
    const back = make("button", "Show the structure as given", "button quiet small") as HTMLButtonElement;
    back.type = "button";
    back.addEventListener("click", () => change({ geometry: "as_given" }, "shape as_given"));
    links.append(none, back);
    box.append(list, links);
    return;
  }

  const legend = make("ul", "", "legend");
  for (const [element, n] of Object.entries(g.elements)) {
    const item = make("li");
    const dot = make("i");
    dot.style.background = colourOf(element);
    item.append(dot, `${element} ${n}`);
    legend.append(item);
  }
  box.append(legend);

  const unit = (key: string) => (unitOf(demo.columns[key]?.unit) ? ` ${unitOf(demo.columns[key]?.unit)}` : "");
  const number = (key: string, digits = 2) => {
    const value = valueOf(s, key, state.geometry);
    return value === null ? show(null) : show(value, digits) + unit(key);
  };
  const v = demo.versions;
  const [a, b, c, alpha, beta, gamma] = g.cell;
  fact(list, "Cell", `${a.toFixed(2)}, ${b.toFixed(2)}, ${c.toFixed(2)} Å`, `${alpha.toFixed(1)}, ${beta.toFixed(1)}, ${gamma.toFixed(1)}°`);
  fact(list, "Density", number("density", 3));
  fact(list, "Periodic in", String(s.checks.qc_dimensionality ?? show(null)), "bonded network, from covalent radii; for the structure as given");
  const from = numbersFrom(g, state.geometry);
  if (from.differs) {
    box.append(make("p", `The pores and the xTB gap below were calculated on ${from.words}, not on the structure shown: the relaxation was not used for them.`, "note warn"));
  }
  fact(list, "Largest cavity (LCD)", number("lcd"), `Zeo++ (pyzeo ${v.pyzeo ?? ""})`);
  fact(list, "Pore limit (PLD)", number("pld"), "largest sphere that can pass");
  fact(list, "Accessible surface", number("accessible_surface_m2_g", 0), `probe radius ${demo.settings.probe_radius} Å`);
  fact(list, "xTB gap", number("xtb_gap_closed_shell"), `${demo.settings.xtb_method} (tblite ${v.tblite ?? ""}); a proxy, not a measured gap`);
  fact(list, "Pores and gap from", g.descriptor_structure === null ? show(null) : from.words, g.descriptor_structure === null ? "only structures that pass the checks get these numbers" : "");
  if (g.relaxation) {
    fact(list, "Volume change", number("relax_volume_change"), `CHGNet; ${g.relaxation.relax_converged ? "converged" : "not converged"} in ${show(g.relaxation.relax_n_steps)} steps`);
  }
  fact(list, "ID", s.id);
  const cif = keyed(make("a", `CIF, ${GEOMETRY_WORDS[state.geometry]}`, "button quiet small") as HTMLAnchorElement, "cif");
  cif.href = `/demo/cif/${g.file}`;
  cif.download = g.file;
  links.append(cif);
  box.append(list, links);
}

let webgl = hasWebGL();
let viewer: Handle | null = null;
let opening: Promise<Handle> | null = null;
let request = 0;
const loaded = new Map<string, Promise<string>>();

/** The text of a CIF file. One that did not arrive is asked for again the next time. */
function file(name: string): Promise<string> {
  let text = loaded.get(name);
  if (!text) {
    text = fetch(`/demo/cif/${name}`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
    loaded.set(name, text);
    text.catch(() => loaded.delete(name));
  }
  return text;
}

/** Shows the picture of the choice at once and the 3D view when it is ready. What arrives for an earlier choice is dropped. */
async function drawStructure() {
  const mine = ++request;
  const s = selected();
  const g = s?.geometries[state.geometry];
  const [stage, still, box, tools, message] = [$("#stage"), $<HTMLImageElement>("#still"), $("#viewer"), $("#tools"), $("#message")];
  delete stage.dataset.shown;
  delete stage.dataset.atoms;
  box.style.visibility = "hidden";
  tools.hidden = true;
  still.hidden = !g;
  stage.classList.toggle("nothing", !g);
  if (!s || !g) {
    message.textContent = s ? whyAbsent(s, state.geometry) : "No structure is selected.";
    return;
  }
  still.src = `/demo/png/${g.file.replace(/\.cif$/, "")}.png`;
  still.alt = `Still picture of ${s.name}, ${GEOMETRY_WORDS[state.geometry]}`;
  if (!webgl) {
    message.textContent = "This browser shows no 3D graphics (WebGL). The picture, the table and the CIF file are complete.";
    return;
  }
  message.textContent = "Loading the 3D view …";
  let cif: string;
  try {
    cif = await file(g.file);
  } catch {
    if (mine === request) message.textContent = "The CIF file could not be loaded, so this is a still picture. Choose the structure again to retry.";
    return;
  }
  if (mine !== request) return;
  try {
    box.hidden = false;
    viewer = await (opening ??= open(box));
    if (mine !== request) return;
    const close = viewer.show(cif, cells, Number(demo.settings.bond_factor), Number(demo.settings.min_distance));
    still.hidden = true;
    tools.hidden = false;
    box.style.visibility = "visible";
    message.textContent = close
      ? `Orange: atoms closer than ${demo.settings.min_distance} Å. Drag to turn, scroll to zoom.`
      : "Bonds are inferred from distances. Drag to turn, scroll to zoom.";
    stage.dataset.shown = g.file;
    stage.dataset.atoms = JSON.stringify(viewer.counts());
  } catch {
    webgl = false;
    box.hidden = true;
    if (mine === request) message.textContent = "The 3D view could not be started. The picture, the table and the CIF file are complete.";
  }
}

let announced = "";
function announce(shown: Structure[]) {
  const s = selected();
  const pore = s ? valueOf(s, "pld", state.geometry) : null;
  const now = [
    shown.length ? `${shown.length} of ${demo.structures.length} rows.` : "No structure matches. Nothing is selected.",
    s ? `Shown: ${s.name}, ${GEOMETRY_WORDS[state.geometry]}.` : "",
    s ? (whyAbsent(s, state.geometry) ?? (s.reason ? `Excluded: ${s.reason}.` : `Pore limit ${show(pore, 2)}${pore === null ? "" : " Å"}.`)) : "",
  ].filter(Boolean).join(" ");
  if (now !== announced && announced) $("#announce").textContent = now;
  announced = now;
}

let drawnFor = "";
function render(focus?: string) {
  const key = focus ?? (document.activeElement as HTMLElement | null)?.dataset.key;
  const shown = rows(demo.structures, state);
  drawControls();
  drawTable(shown);
  drawDetails();
  drawDownloads(shown);
  announce(shown);
  history.replaceState(null, "", location.pathname + location.search + address(state));
  // The view is drawn again when it has to show something else, and not for a sort: that would undo how the reader turned it.
  const wanted = `${state.selected} ${state.geometry} ${cells}`;
  if (wanted !== drawnFor || !$("#stage").dataset.shown) void drawStructure();
  drawnFor = wanted;
  if (key) document.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]:is(button, input, a)`)?.focus({ preventScroll: true });
}

function change(what: Partial<State>, focus?: string) {
  state = next(demo.structures, state, what);
  $("#notice").hidden = true;
  render(focus);
}

function toStart() {
  state = reset(demo.structures, state);
  $("#notice").hidden = true;
  render();
}

function unknown(id: string | null) {
  const notice = $("#notice");
  notice.hidden = id === null;
  notice.textContent = id === null ? "" : `No example structure has the ID ${id.slice(0, 60)}. This is ${selected()?.name}.`;
}

const controls = $<HTMLFormElement>("#controls");
controls.hidden = false;
controls.addEventListener("submit", (event) => event.preventDefault());
controls.addEventListener("change", (event) => {
  const input = event.target as HTMLInputElement;
  if (input.name === "view") change({ view: input.value as View });
  if (input.name === "numbers") change({ geometry: input.value as GeometryName });
});
$("#filter").addEventListener("input", (event) => change({ query: (event.target as HTMLInputElement).value }));
$("#clear").addEventListener("click", toStart);
$("#clear-empty").addEventListener("click", () => {
  toStart();
  $("#filter").focus(); // the button that was pressed is gone
});
addEventListener("hashchange", () => {
  const wanted = fromAddress(demo.structures, state, location.hash);
  state = wanted.state;
  render();
  unknown(wanted.unknown);
});
$("#csv").hidden = false;
$("#csv").addEventListener("click", () => {
  const text = csv(rows(demo.structures, state), state.geometry, demo.columns);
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
    render();
  }
});

render();
unknown(asked.unknown);
export {};
