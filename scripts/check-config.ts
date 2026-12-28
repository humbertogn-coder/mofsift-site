/** `npm run check`: the configuration, the copied documentation and the demo are consistent. */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { problems, type SiteConfig } from "../src/lib/site.ts";

const read = (path: string) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const config: SiteConfig = read("site.config.json");
const found = problems(config);

const docs = read("src/data/docs-source.json");
const pages = readdirSync(new URL("../src/content/docs/", import.meta.url)).filter((f) => f.endsWith(".md"));
if (docs.pages.length !== pages.length) found.push("src/content/docs does not match src/data/docs-source.json; run npm run sync-docs");

const demo = read("src/data/demo.json");
for (const structure of demo.structures) {
  for (const geometry of Object.values(structure.geometries) as { file: string }[]) {
    if (!existsSync(new URL(`../public/demo/cif/${geometry.file}`, import.meta.url))) found.push(`missing ${geometry.file}`);
  }
}
const expected = config.release.version ?? config.developmentVersion;
if (demo.versions.mofsift !== expected) found.push(`the demo was made with mofsift ${demo.versions.mofsift}, and the site is about ${expected}`);
if (docs.version !== expected) found.push(`the documentation is that of mofsift ${docs.version}, and the site is about ${expected}`);
if (found.length) {
  console.error(found.map((p) => `- ${p}`).join("\n"));
  process.exit(1);
}
console.log(`configuration, ${pages.length} pages of documentation and ${demo.structures.length} structures: consistent`);
