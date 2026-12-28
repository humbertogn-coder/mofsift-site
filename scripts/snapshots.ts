/**
 * Still pictures of the structures, for browsers without WebGL and for the start page.
 *
 *     npm run build && node scripts/snapshots.ts
 *
 * They come from the 3D view of the built site itself, so they show what the reader would see.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { serve } from "../tests/server.ts";

const demo = JSON.parse(readFileSync(new URL("../src/data/demo.json", import.meta.url), "utf8"));
const out = new URL("../public/demo/png/", import.meta.url);
mkdirSync(out, { recursive: true });
const server = await serve(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
for (const structure of demo.structures) {
  for (const [shape, geometry] of Object.entries(structure.geometries) as [string, { file: string }][]) {
    await page.goto("about:blank");
    await page.goto(`${server.url}/explorer/#${structure.id}`);
    await page.addStyleTag({ content: ".explorer{display:block}.stage{height:720px!important;width:960px!important}" });
    await page.evaluate(() => window.dispatchEvent(new Event("resize")));
    if (shape === "relaxed") await page.check('input[name="shape"][value="relaxed"]', { force: true });
    await page.waitForSelector(`#stage[data-shown="${geometry.file}"]`);
    await page.click('[data-do="reset"]');
    await page.waitForTimeout(400);
    const uri: string = await page.locator("#viewer canvas").first().evaluate(
      (canvas) =>
        new Promise((done) => {
          document.querySelector<HTMLButtonElement>('[data-do="reset"]')!.click();
          requestAnimationFrame(() => done((canvas as HTMLCanvasElement).toDataURL("image/png")));
        }),
    );
    writeFileSync(new URL(geometry.file.replace(".cif", ".png"), out), Buffer.from(uri.split(",")[1], "base64"));
    console.log(geometry.file);
  }
}
copyFileSync(new URL("zn4o_bdc.png", out), new URL("../src/assets/zn4o_bdc.png", import.meta.url));

// The picture for links shared elsewhere: the name, the sentence, and the same structure.
const mark = readFileSync(new URL("../public/favicon.svg", import.meta.url), "utf8");
const picture = readFileSync(new URL("zn4o_bdc.png", out)).toString("base64");
await page.setViewportSize({ width: 1200, height: 630 });
await page.goto(`${server.url}/404.html`);
await page.setContent(`<html><head>${await page.evaluate(() => [...document.querySelectorAll("link[rel=stylesheet]")].map((l) => l.outerHTML).join(""))}</head>
<body style="margin:0;width:1200px;height:630px;display:grid;grid-template-columns:600px 600px;align-items:center;background:#fff">
<div style="padding-left:64px"><div style="display:flex;align-items:center;gap:18px;font-size:54px;font-weight:600;letter-spacing:-.02em"><span style="width:72px;display:inline-block;line-height:0">${mark}</span>mofsift</div>
<p style="font-size:40px;line-height:1.25;margin:34px 0 0">Screen metal–organic frameworks with Python.</p></div>
<img src="data:image/png;base64,${picture}" style="width:600px;height:630px;object-fit:cover"></body></html>`);
await page.waitForTimeout(500);
await page.screenshot({ path: new URL("../public/social.png", import.meta.url).pathname });
await browser.close();
server.close();
