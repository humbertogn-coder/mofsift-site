/** One state behind the table, the panel, the 3D view and the downloads. The values are those of tests/fixtures/reference.json. */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { START, csv, next, rows, type Demo } from "../../src/lib/explorer.ts";

const demo: Demo = JSON.parse(readFileSync("src/data/demo.json", "utf8"));
const by = (name: string) => demo.structures.find((s) => s.name === name)!;
const [BDC, BPDC, DAMAGED] = ["zn4o_bdc", "zn4o_bpdc", "damaged_zn4o_bdc"].map(by);

const radio = (page: Page, name: string, value: string) => page.locator(`input[name="${name}"][value="${value}"]`);
/** As a reader does it: a click on the words. Playwright waits until the page has stopped scrolling. */
const choose = (page: Page, name: string, value: string) => page.locator("label").filter({ has: radio(page, name, value) }).click();
const pick = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const row = (page: Page, id: string) => page.locator(`#rows tr[data-id="${id}"]`);
const cif = (page: Page) => page.locator('#details a[href$=".cif"]');
const drawn = (page: Page, file: string) => expect(page.locator(`#stage[data-shown="${file}"]`)).toBeAttached({ timeout: 30_000 });

/** Table, panel, both controls, link, address and 3D view speak of the same structure and geometry. */
async function agree(page: Page, id: string, geometry: "as_given" | "relaxed") {
  const s = demo.structures.find((x) => x.id === id)!;
  const g = s.geometries[geometry]!;
  await expect(page.locator('#rows tr[aria-selected="true"]')).toHaveCount(1);
  await expect(row(page, id)).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#name")).toHaveText(s.name);
  await expect(radio(page, "numbers", geometry)).toBeChecked();
  await expect(radio(page, "shape", geometry)).toBeChecked();
  await expect(cif(page)).toHaveAttribute("href", `/demo/cif/${g.file}`);
  await expect(page.locator("#details")).toContainText(id);
  expect(new URL(page.url()).hash).toContain(id);
  await drawn(page, g.file);
  expect(JSON.parse((await page.locator("#stage").getAttribute("data-atoms"))!)).toEqual(g.elements);
}

/** The panel and the 3D view hold nothing of the structure. */
async function gone(page: Page, name: string) {
  await expect(page.locator("#name")).not.toHaveText(name);
  await expect(page.locator(`#stage[data-shown^="${name}"]`)).toHaveCount(0);
  await expect(page.locator(`#details a[href*="/${name}"]`)).toHaveCount(0);
}

test("zn4o_bdc as given: table and panel show 9.95 and 2.86, and the link is its CIF", async ({ page }) => {
  await page.goto("/explorer/");
  await pick(page, "zn4o_bdc");
  for (const place of [row(page, BDC.id), page.locator("#details")]) {
    await expect(place).toContainText("9.95");
    await expect(place).toContainText("2.86");
  }
  await expect(page.locator("#details")).toContainText("9.95 Å");
  await expect(page.locator("#details")).toContainText("2.86 eV");
  await agree(page, BDC.id, "as_given");
});

for (const control of ["numbers", "shape"]) {
  test(`relaxed, from the control "${control}": table and panel show 9.56 and 3.37, viewer and link its relaxed CIF`, async ({ page }) => {
    await page.goto("/explorer/");
    await pick(page, "zn4o_bdc");
    await choose(page, control, "relaxed");
    for (const place of [row(page, BDC.id), page.locator("#details")]) {
      await expect(place).toContainText("9.56");
      await expect(place).toContainText("3.37");
      await expect(place).not.toContainText("9.95");
    }
    await agree(page, BDC.id, "relaxed");
    await choose(page, control, "as_given");
    await agree(page, BDC.id, "as_given");
  });
}

test("Excluded: only the damaged structure, its reason, and nothing left of the intact one", async ({ page }) => {
  await page.goto("/explorer/");
  await pick(page, "zn4o_bdc");
  await agree(page, BDC.id, "as_given");
  await choose(page, "view", "excluded");
  await expect(page.locator("#rows tr")).toHaveCount(1);
  await expect(page.locator("#details")).toContainText("closer than 0.7 A");
  await agree(page, DAMAGED.id, "as_given");
  await gone(page, "zn4o_bdc");
  await expect(page.locator("#caption")).toContainText("Showing 1 excluded structure out of 4 total");
});

test("the damaged structure has no relaxed geometry: said in words, no number, no file", async ({ page }) => {
  await page.goto("/explorer/");
  await pick(page, "damaged_zn4o_bdc");
  await agree(page, DAMAGED.id, "as_given");
  await choose(page, "numbers", "relaxed");
  await expect(radio(page, "shape", "relaxed")).toBeChecked();
  const panel = page.locator("#details");
  await expect(panel).toContainText("no relaxed structure");
  await expect(panel).not.toContainText(/\d Å|\d eV|\d g\/cm³/);
  await expect(page.locator('#details a[href*="relaxed"]')).toHaveCount(0);
  await expect(page.locator("#stage[data-shown]")).toHaveCount(0);
  await expect(page.locator("#still")).toBeHidden();
  await expect(page.locator("#viewer")).toBeHidden();
  await page.getByRole("button", { name: /show the structure as given/i }).click();
  await agree(page, DAMAGED.id, "as_given");
});

test("the selection is always a visible row, or there is none", async ({ page }, info) => {
  await page.goto("/explorer/");
  await pick(page, "damaged_zn4o_bdc");
  await choose(page, "view", "selected");
  await agree(page, BDC.id, "as_given"); // the first visible row
  await gone(page, "damaged_zn4o_bdc");
  await pick(page, "zn4o_bpdc");
  if (info.project.name !== "phone") {
    await page.locator('th[data-key="lcd"] button').click();
    await agree(page, BPDC.id, "as_given"); // sorting keeps it
  }
  await page.locator("#filter").fill("bpdc");
  await agree(page, BPDC.id, "as_given");
  await expect(page.locator("#caption")).toContainText("Showing 1 of 3 selected structures");
  await expect(page.locator("#caption")).toContainText("4 in total");
  await page.locator("#filter").fill("copper");
  await expect(page.locator("#rows tr")).toHaveCount(0);
  await expect(page.locator("#empty")).toBeVisible();
  await expect(page.locator("#csv")).toBeDisabled();
  await expect(page.locator('#details a[href$=".cif"], #details dl, #details input')).toHaveCount(0);
  await expect(page.locator("#stage[data-shown]")).toHaveCount(0);
  for (const id of ["#still", "#viewer", "#tools"]) await expect(page.locator(id)).toBeHidden();
  expect(new URL(page.url()).hash).toBe("");
  await page.locator("#clear-empty").click();
  await expect(page.locator("#rows tr")).toHaveCount(4);
  await agree(page, BDC.id, "as_given"); // the structure the page starts with
});

test("Reset brings the first view back, with the structure that was chosen", async ({ page }) => {
  await page.goto("/explorer/");
  await pick(page, "zn4o_bpdc");
  await choose(page, "numbers", "relaxed");
  await agree(page, BPDC.id, "relaxed");
  await page.locator("#clear").click();
  await agree(page, BPDC.id, "as_given");
  await expect(radio(page, "view", "all")).toBeChecked();
});

test("after quick changes everything belongs to the last choice, also when an earlier file arrives late", async ({ page }) => {
  // The first request of every file waits; the later the choice, the shorter the wait.
  let wait = 900;
  await page.route("**/demo/cif/*.cif", async (route) => {
    const now = (wait = Math.max(0, wait - 220));
    await new Promise((done) => setTimeout(done, now));
    await route.continue();
  });
  await page.goto("/explorer/");
  await expect(page.locator("#controls")).toBeVisible();
  await page.evaluate(
    ([a, b]) => {
      const row = (id: string) => document.querySelector<HTMLButtonElement>(`tr[data-id="${id}"] .pick`)!.click();
      const shape = (name: string, value: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!.click();
      row(a);
      shape("numbers", "relaxed");
      row(b);
      shape("shape", "as_given");
      row(a);
      shape("shape", "relaxed");
      row(b);
      shape("numbers", "as_given");
      shape("numbers", "relaxed");
    },
    [BDC.id, BPDC.id],
  );
  await agree(page, BPDC.id, "relaxed");
  await page.waitForTimeout(1500);
  await agree(page, BPDC.id, "relaxed");
  await expect(page.locator("#viewer canvas"), "one 3D view, however quick the clicks").toHaveCount(1);
});

test("a CIF file that does not arrive leaves the picture of that structure, and the next one works", async ({ page }) => {
  await page.route(`**/demo/cif/${BPDC.geometries.as_given.file}`, (route) => route.abort());
  await page.goto("/explorer/");
  await agree(page, BDC.id, "as_given");
  await pick(page, "zn4o_bpdc");
  await expect(page.locator("#message")).toContainText("could not be loaded");
  await expect(page.locator("#still")).toBeVisible();
  await expect(page.locator("#still")).toHaveAttribute("src", /zn4o_bpdc\.png$/);
  await expect(page.locator("#stage[data-shown]")).toHaveCount(0);
  await pick(page, "zn4o_bdc");
  await agree(page, BDC.id, "as_given");
});

test("addresses: with an ID, with a geometry, with an ID that does not exist, and changed by hand", async ({ page }) => {
  await page.goto(`/explorer/#${BPDC.id}`);
  await agree(page, BPDC.id, "as_given");
  await choose(page, "shape", "relaxed");
  const address = page.url();
  await page.goto("about:blank");
  await page.goto(address);
  await agree(page, BPDC.id, "relaxed");
  await page.goto("about:blank");
  await page.goto("/explorer/#msf-0000000000000000");
  await expect(page.locator("#notice")).toContainText("msf-0000000000000000");
  await agree(page, BDC.id, "as_given");
  await choose(page, "view", "selected");
  await page.evaluate((id) => (location.hash = id), DAMAGED.id);
  await agree(page, DAMAGED.id, "as_given"); // a hidden row is brought back
});

test("the keyboard keeps its place, and a change is announced", async ({ page }) => {
  await page.goto("/explorer/");
  await radio(page, "shape", "as_given").focus();
  await page.keyboard.press("ArrowRight");
  await agree(page, BDC.id, "relaxed");
  await expect(radio(page, "shape", "relaxed")).toBeFocused();
  await expect(page.locator("#announce")).toContainText("zn4o_bdc");
  await expect(page.locator("#announce")).toContainText("relaxed with CHGNet");
  await expect(page.locator("#announce")).toContainText("9.56 Å");
  await radio(page, "numbers", "relaxed").focus();
  await page.keyboard.press("ArrowLeft");
  await agree(page, BDC.id, "as_given");
  await expect(radio(page, "numbers", "as_given")).toBeFocused();
});

test("without WebGL the picture follows the choice too", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof get;
  });
  await page.goto("/explorer/");
  const still = page.locator("#still");
  await expect(still).toHaveAttribute("src", /\/zn4o_bdc\.png$/);
  await choose(page, "numbers", "relaxed");
  await expect(still).toHaveAttribute("src", /zn4o_bdc_relaxed\.png$/);
  await expect(still).toHaveAttribute("alt", /relaxed with CHGNet/);
  await expect(cif(page)).toHaveAttribute("href", /zn4o_bdc_relaxed\.cif$/);
  await choose(page, "view", "excluded");
  await expect(still).toBeHidden();
  await choose(page, "numbers", "as_given");
  await expect(still).toHaveAttribute("src", /damaged_zn4o_bdc\.png$/);
  await expect(still).toBeVisible();
});

test("the downloads follow the geometry, the filter and the order; the fixed ones do not", async ({ page }, info) => {
  await page.goto("/explorer/");
  const [recipe, zip] = [page.locator("#recipe"), page.locator("#recipe-zip")];
  await expect(recipe).toHaveAttribute("href", "/recipes/02_geometry_and_xtb.py");
  await expect(zip).toContainText("all 4 structures, as given");
  await choose(page, "numbers", "relaxed");
  await expect(recipe).toHaveAttribute("href", "/recipes/03_chgnet_relaxation.py");
  await expect(zip).toHaveAttribute("href", "/demo/03_chgnet_relaxation.zip");
  await expect(zip).toContainText("all 4 structures, relaxed with CHGNet");
  await choose(page, "view", "selected");
  let state = next(demo.structures, START, { view: "selected", geometry: "relaxed" });
  if (info.project.name !== "phone") {
    await page.locator('th[data-key="pld"] button').click();
    state = next(demo.structures, state, { sort: "pld" });
  }
  await expect(page.locator("#csv")).toHaveText("CSV of the 3 visible rows, relaxed with CHGNet");
  const waiting = page.waitForEvent("download");
  await page.locator("#csv").click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe("mofsift_examples_selected_relaxed.csv");
  expect(readFileSync((await download.path())!, "utf8")).toBe(csv(rows(demo.structures, state), "relaxed", demo.columns));
  await page.getByText("All files. These stay the same").click();
  for (const link of await page.locator('.explorer details a[download], #recipe, #recipe-zip').evaluateAll((all) => all.map((a) => a.getAttribute("href")!))) {
    expect((await page.request.get(link)).status(), link).toBe(200);
  }
  await expect(page.getByRole("link", { name: "Basic QC bundle, 3 selected structures (ZIP)" })).toHaveAttribute("href", "/demo/bundle.zip");
});

test("on a wide screen no column of the table is cut off", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop");
  await page.goto("/explorer/");
  for (const geometry of ["as_given", "relaxed"]) {
    await choose(page, "numbers", geometry);
    expect(await page.locator(".table-scroll").first().evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  }
});

test("the exercise with the pore limit shows the change of the choice", async ({ page }) => {
  await page.goto("/examples/#decision");
  const cells = await page.locator("#pore-table tbody tr").evaluateAll((all) => all.map((tr) => [...tr.children].map((td) => td.textContent!.trim())));
  expect(cells).toEqual([
    ["damaged_zn4o_bdc", "not calculated", "no: failed the checks", "not calculated", "no: failed the checks"],
    ["zn4o_bdc", "9.95", "yes", "9.56", "no"],
    ["zn4o_bdc_nh2", "7.66", "no", "7.91", "no"],
    ["zn4o_bpdc", "14.54", "yes", "13.75", "yes"],
  ]);
});

test("three ways in lead to the examples, the install commands and the recipes", async ({ page }) => {
  for (const from of ["/", "/start/"]) {
    for (const [name, to] of [["Explore the four examples", "/explorer/"], ["Screen your own CIFs", "/start/#install"], ["Reproduce the calculations", "/examples/#recipes"]]) {
      await page.goto(from);
      await page.getByRole("link", { name }).click();
      await expect(page).toHaveURL(new RegExp(`${to.replace(/[/#]/g, "\\$&")}`));
    }
  }
});
