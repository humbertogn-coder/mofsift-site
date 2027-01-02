/** What search engines and links elsewhere get, in the three ways the site is built. Each build goes to a folder of its own. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const HOST = "https://example.org";
const root = new URL("../../", import.meta.url).pathname;
const config = JSON.parse(readFileSync(join(root, "site.config.json"), "utf8"));
const folders: string[] = [];
after(() => folders.forEach((f) => rmSync(f, { recursive: true, force: true })));

function build(env: Record<string, string>) {
  const out = mkdtempSync(join(tmpdir(), "mofsift-site-"));
  folders.push(out);
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(SITE_URL|WORKERS_CI_BRANCH|CF_PAGES_BRANCH|NODE_)/.test(k)));
  execFileSync("npx", ["astro", "build", "--force", "--outDir", out], { cwd: root, env: { ...clean, ...env }, stdio: "pipe" });
  const read = (path: string) => readFileSync(join(out, path), "utf8");
  const pages = (readdirSync(out, { recursive: true }) as string[]).filter((f) => f.endsWith("index.html"));
  return { read, pages };
}
const noindex = (html: string) => html.includes('<meta name="robots" content="noindex"');
const canonical = (html: string) => /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1] ?? null;

test("production with a known address: indexed, with full addresses, and drafts kept out", () => {
  const { read, pages } = build({ SITE_URL: HOST, WORKERS_CI_BRANCH: "main" });
  const sitemap = read("sitemap.xml");
  assert.match(read("robots.txt"), new RegExp(`Allow: /\\nSitemap: ${HOST}/sitemap.xml`));
  for (const page of pages) {
    const path = `/${page.replace(/index\.html$/, "")}`;
    const html = read(page);
    const draft = path === "/benchmarks/" && !config.benchmarksReviewed;
    assert.equal(noindex(html), draft, path);
    assert.equal(canonical(html), draft ? null : HOST + path, path);
    assert.equal(sitemap.includes(`<loc>${HOST}${path}</loc>`), !draft, `${path} in the sitemap`);
    assert.ok(html.includes(`<meta property="og:image" content="${HOST}/social.png"`), path);
    assert.ok(!/localhost|127\.0\.0\.1/.test(/<head>[\s\S]*<\/head>/.exec(html)![0]), path);
  }
});

for (const [name, env] of [
  ["a preview of another branch, even when it is given the address", { SITE_URL: HOST, WORKERS_CI_BRANCH: "draft" }],
  ["no address yet", { WORKERS_CI_BRANCH: "main" }],
] as [string, Record<string, string>][]) {
  test(`${name}: nothing is offered to search engines`, () => {
    const { read, pages } = build(env);
    assert.match(read("robots.txt"), /Disallow: \/\n/);
    assert.ok(!read("sitemap.xml").includes("<loc>"));
    for (const page of pages) {
      assert.ok(noindex(read(page)), page);
      assert.equal(canonical(read(page)), null, page);
      assert.ok(!/localhost|127\.0\.0\.1/.test(/<head>[\s\S]*<\/head>/.exec(read(page))![0]), page);
    }
  });
}
