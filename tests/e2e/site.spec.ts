import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { csv, rows, show, START, valueOf, type Demo } from "../../src/lib/explorer.ts";

const demo: Demo = JSON.parse(readFileSync("src/data/demo.json", "utf8"));
const docs = JSON.parse(readFileSync("src/data/docs-source.json", "utf8")).pages.map((p: { slug: string }) => `/docs/${p.slug}/`);
const PAGES = ["/", "/start/", "/docs/", "/examples/", "/explorer/", "/benchmarks/", "/releases/", "/cite/", "/about/"];

/** Fails a test when a page logs an error, breaks the content policy, or asks another site for something. */
async function watch(page: Page) {
  const seen: string[] = [];
  page.on("console", (m) => m.type() === "error" && seen.push(m.text()));
  page.on("pageerror", (e) => seen.push(String(e)));
  page.on("request", (r) => !/^(http:\/\/127\.0\.0\.1:4322|data:|blob:)/.test(r.url()) && seen.push(`asks ${r.url()}`));
  page.on("response", (r) => r.status() >= 400 && seen.push(`${r.status()} ${r.url()}`));
  return seen;
}

for (const path of PAGES) {
  test(`${path}: loads clean, fits the screen, is accessible`, async ({ page }, info) => {
    const seen = await watch(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1")).toHaveCount(1);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, "the page scrolls sideways").toBeLessThanOrEqual(0);
    const found = await new AxeBuilder({ page }).analyze();
    expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
    expect(seen).toEqual([]);
    const loaded = await page.evaluate(() => performance.getEntriesByType("resource").some((r) => (r as PerformanceResourceTiming).decodedBodySize > 400_000 && r.name.endsWith(".js")));
    expect(loaded, "3Dmol.js belongs to the explorer only").toBe(path === "/explorer/");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}${path.replace(/\//g, "_")}.png`, fullPage: true });
  });
}

test("every page of the documentation loads, fits the screen and has working links", async ({ page }) => {
  test.setTimeout(300_000);
  const seen = await watch(page);
  const ids = new Map<string, Set<string>>();
  const links: [string, string][] = [];
  for (const path of [...PAGES, ...docs]) {
    await page.goto(path);
    ids.set(path, new Set(await page.locator("[id]").evaluateAll((all) => all.map((e) => e.id))));
    for (const href of await page.locator("a[href]").evaluateAll((all) => all.map((a) => a.getAttribute("href")!))) if (!/^https?:/.test(href)) links.push([path, href]);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect.soft(wide, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    const found = await new AxeBuilder({ page }).analyze();
    expect.soft(found.violations.map((v) => `${path} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target).join(" ")}`)).toEqual([]);
  }
  const broken: string[] = [];
  const files = new Map<string, boolean>();
  for (const [from, href] of links) {
    const url = new URL(href, `http://127.0.0.1:4322${from}`);
    if (ids.has(url.pathname)) {
      if (url.hash && !ids.get(url.pathname)!.has(decodeURIComponent(url.hash.slice(1)))) broken.push(`${from} -> ${href}`);
      continue;
    }
    if (!files.has(url.pathname)) files.set(url.pathname, (await page.request.get(url.pathname)).ok());
    if (!files.get(url.pathname)) broken.push(`${from} -> ${href}`);
  }
  expect(broken).toEqual([]);
  expect(seen).toEqual([]);
});

test("an address that does not exist gives the 404 page", async ({ page }) => {
  const response = await page.goto("/docs/nothing/");
  expect(response!.status()).toBe(404);
  await expect(page.locator("h1")).toHaveText("There is no page here");
});

test("the search finds a column, says when it finds nothing, and keeps the query on reload", async ({ page }) => {
  await page.goto("/docs/");
  await page.getByLabel("Search the documentation").fill("probe radius");
  await expect(page.locator("#results li").first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Search the documentation")).toHaveValue("probe radius");
  await expect(page.locator("#results li").first()).toBeVisible();
  await page.getByLabel("Search the documentation").fill("zzzzqq");
  await expect(page.locator("#found")).toContainText("Nothing holds all the words");
  await page.getByLabel("Search the documentation").fill("descriptor_structure");
  await page.locator("#results a").first().click();
  await expect(page).toHaveURL(/\/docs\/[\w-]+\/(#.+)?$/);
});

test("the explorer shows the values of the run, structure by structure", async ({ page }, info) => {
  const seen = await watch(page);
  await page.goto("/explorer/");
  for (const s of demo.structures) {
    await page.getByRole("button", { name: s.name, exact: true }).click();
    await expect(page.locator("#name")).toHaveText(s.name);
    const file = s.geometries.as_given.file;
    await expect(page.locator(`#stage[data-shown="${file}"]`)).toBeAttached({ timeout: 30_000 });
    expect(JSON.parse((await page.locator("#stage").getAttribute("data-atoms"))!), "atoms read by the viewer").toEqual(s.geometries.as_given.elements);
    const facts = page.locator("#details");
    await expect(facts).toContainText(s.formula);
    await expect(facts).toContainText(s.id);
    if (s.reason) {
      await expect(facts).toContainText(s.reason);
      await expect(facts).toContainText("not calculated");
      await expect(page.locator('input[name="shape"][value="relaxed"]')).toBeDisabled();
    } else {
      await expect(facts).toContainText(`${show(valueOf(s, "lcd", "as_given"), 2)} Å`);
      await page.locator("#details .segments label").nth(1).click();
      await expect(page.locator(`#stage[data-shown="${s.geometries.relaxed!.file}"]`)).toBeAttached();
      await expect(facts).toContainText(`${show(valueOf(s, "lcd", "relaxed"), 2)} Å`);
      await page.locator("#details .segments label").nth(0).click();
    }
    if (process.env.SHOTS && (s.name === "zn4o_bdc" || s.reason)) {
      await expect(page.locator(`#stage[data-shown="${file}"]`)).toBeAttached();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}_explorer_${s.name}.png`, fullPage: true });
    }
  }
  expect(seen).toEqual([]);
});

test("filter, sort, reset, and the download holds the rows on the screen", async ({ page }) => {
  await page.goto("/explorer/");
  const names = () => page.locator("#rows .pick").allTextContents();
  await page.locator('input[name="view"][value="excluded"]').check({ force: true });
  expect(await names()).toEqual(["damaged_zn4o_bdc"]);
  const waiting = page.waitForEvent("download");
  await page.locator("#csv").click();
  const text = readFileSync((await (await waiting).path())!, "utf8");
  expect(text).toBe(csv(rows(demo.structures, { ...START, view: "excluded" }), "as_given"));
  await page.locator("#filter").fill("copper");
  await expect(page.locator("#empty")).toBeVisible();
  await page.locator("#clear-empty").click();
  expect(await names()).toHaveLength(4);
  if (await page.locator('th[data-key="lcd"] button').isVisible()) {
    await page.locator('th[data-key="lcd"] button').click();
    expect(await names()).toEqual(rows(demo.structures, { ...START, sort: "lcd" }).map((s) => s.name));
    await page.locator('th[data-key="lcd"] button').click();
    expect(await names()).toEqual(rows(demo.structures, { ...START, sort: "lcd", descending: true }).map((s) => s.name));
    await expect(page.locator('th[data-key="lcd"]')).toHaveAttribute("aria-sort", "descending");
  }
});

test("the explorer works with the keyboard alone", async ({ page }) => {
  await page.goto("/explorer/");
  await page.getByRole("button", { name: "zn4o_bpdc", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#name")).toHaveText("zn4o_bpdc");
  await expect(page.getByRole("button", { name: "zn4o_bpdc", exact: true })).toBeFocused();
  await page.locator('input[name="view"][value="all"]').focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#rows tr")).toHaveCount(3);
  const outline = await page.locator('input[name="view"][value="selected"] + span').evaluate((e) => getComputedStyle(e).outlineStyle);
  expect(outline).toBe("solid");
});

test("without WebGL there is a picture, the table and the CIF file", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof get;
  });
  await page.goto("/explorer/");
  await expect(page.locator("#message")).toContainText("shows no 3D graphics");
  await expect(page.locator("#still")).toBeVisible();
  expect(await page.locator("#still").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(400);
  await page.getByRole("button", { name: "damaged_zn4o_bdc", exact: true }).click();
  await expect(page.locator("#details")).toContainText("closer than 0.7 A");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the start page, the documentation and the table can be read", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toHaveText("Screen metal–organic frameworks with Python.");
    await expect(page.getByText("ms.example_cifs").first()).toBeVisible();
    await page.goto("/docs/");
    await expect(page.locator("#all a").first()).toBeVisible();
    await page.goto("/explorer/");
    await expect(page.locator("#rows tr")).toHaveCount(4);
    await expect(page.locator("#rows")).toContainText("closer than 0.7 A");
  });
});

test("nothing promises a package or a DOI that does not exist", async ({ page }) => {
  const config = JSON.parse(readFileSync("site.config.json", "utf8"));
  test.skip(config.state !== "development");
  for (const path of ["/", "/start/", "/cite/", "/releases/", "/examples/"]) {
    await page.goto(path);
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/pip install "?mofsift/);
    expect(await page.locator('a[href*="pypi.org/project/mofsift"]').count()).toBe(0);
    expect(await page.locator('meta[name="robots"][content="noindex"]').count()).toBe(1);
    expect(await page.locator('link[rel="canonical"]').count()).toBe(0);
  }
});
