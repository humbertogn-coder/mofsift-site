/**
 * `npm run check`: the configuration, the copied documentation, the benchmarks, the demo and the recipes are consistent and
 * come from the commit that the site tells people to install.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { mixedCommits, problems, strayCommits, type SiteConfig } from "../src/lib/site.ts";

const at = (path: string) => new URL(`../${path}`, import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(at(path), "utf8"));
const walk = (dir: string): string[] => readdirSync(at(dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
const config: SiteConfig = read("site.config.json");
const found = problems(config);

const docs = read("src/data/docs-source.json");
const pages = readdirSync(at("src/content/docs/")).filter((f) => f.endsWith(".md"));
if (docs.pages.length !== pages.length) found.push("src/content/docs does not match src/data/docs-source.json; run npm run sync-docs");

const demo = read("src/data/demo.json");
const manifest = read("public/demo/manifest.json");
const recipes = readdirSync(at("public/recipes/")).filter((f) => /^\d\d_.*\.py$/.test(f));
found.push(
  ...mixedCommits(config, {
    "the documentation": docs.commit,
    "/benchmarks/": read("src/data/benchmarks.json").commit,
    "the demo": demo.source.commit,
    "public/demo/manifest.json": manifest.mofsift_commit,
    ...Object.fromEntries(recipes.map((f) => [`public/recipes/${f}`, /^COMMIT = "(\w+)"$/m.exec(readFileSync(at(`public/recipes/${f}`), "utf8"))?.[1] ?? "none"])),
  }),
);
for (const r of demo.recipes) for (const f of [`public/recipes/${r.file}`, `public/demo/${r.zip}`]) if (!existsSync(at(f))) found.push(`missing ${f}`);

for (const [name, about] of Object.entries(manifest.files) as [string, { sha256: string }][]) {
  const path = at(`public/demo/${name}`);
  if (!existsSync(path)) found.push(`missing public/demo/${name}`);
  else if (createHash("sha256").update(readFileSync(path)).digest("hex") !== about.sha256) found.push(`public/demo/${name} is not the file of the manifest`);
}
for (const structure of demo.structures) {
  for (const [geometry, g] of Object.entries(structure.geometries) as [string, { file: string; sha256: string }][]) {
    const listed = manifest.files[`cif/${g.file}`];
    if (listed?.sha256 !== g.sha256 || listed.id !== structure.id || listed.geometry !== geometry) found.push(`cif/${g.file}: demo and manifest disagree`);
  }
}

const texts = ["README.md", ...["src", "public", "scripts"].flatMap(walk)].filter((f) => /\.(md|astro|ts|py|json|csv|txt|yaml)$/.test(f));
for (const f of texts) for (const c of strayCommits(config, readFileSync(at(f), "utf8"))) found.push(`${f} names commit ${c}, which is neither verifiedCommit nor in otherCommits`);

const expected = config.release.version ?? config.developmentVersion;
if (demo.versions.mofsift !== expected) found.push(`the demo was made with mofsift ${demo.versions.mofsift}, and the site is about ${expected}`);
if (docs.version !== expected) found.push(`the documentation is that of mofsift ${docs.version}, and the site is about ${expected}`);
if (found.length) {
  console.error(found.map((p) => `- ${p}`).join("\n"));
  process.exit(1);
}
console.log(`configuration, ${pages.length} pages of documentation, ${demo.structures.length} structures, ${recipes.length} recipes, ${Object.keys(manifest.files).length} files: consistent, commit ${config.verifiedCommit.slice(0, 7)}`);
