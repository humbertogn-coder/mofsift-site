import { excerpt, search, type Section } from "./docs.ts";

const form = document.querySelector<HTMLFormElement>("#search")!;
const input = form.querySelector<HTMLInputElement>("#q")!;
const found = form.querySelector<HTMLElement>("#found")!;
const results = form.querySelector<HTMLElement>("#results")!;
const all = document.querySelector<HTMLElement>("#all")!;
form.hidden = false;
form.addEventListener("submit", (event) => event.preventDefault());

let index: Promise<Section[]> | undefined;
const load = () => (index ??= fetch("/search-index.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))));
input.addEventListener("focus", () => void load().catch(() => {}), { once: true });

async function run() {
  const query = input.value.trim();
  history.replaceState(null, "", query ? `?q=${encodeURIComponent(query)}` : location.pathname);
  all.hidden = query !== "";
  results.replaceChildren();
  if (!query) return void (found.textContent = "");
  let sections: Section[];
  try {
    sections = await load();
  } catch {
    all.hidden = false;
    index = undefined;
    return void (found.textContent = "The search could not be loaded. The pages are listed below.");
  }
  if (query !== input.value.trim()) return;
  const hits = search(sections, query);
  found.textContent = hits.length
    ? `${hits.length === 12 ? "The 12 best places" : `${hits.length} place${hits.length === 1 ? "" : "s"}`} for “${query}”`
    : `Nothing holds all the words of “${query}”. Try one word, or the name of a column such as lcd.`;
  for (const hit of hits) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = `/docs/${hit.slug}/${hit.anchor ? `#${hit.anchor}` : ""}`;
    link.textContent = hit.anchor ? `${hit.page}: ${hit.heading}` : hit.page;
    const text = document.createElement("p");
    text.textContent = excerpt(hit, query);
    item.append(link, text);
    results.append(item);
  }
}
input.addEventListener("input", () => void run());
const start = new URLSearchParams(location.search).get("q");
if (start) {
  input.value = start;
  void run();
}
