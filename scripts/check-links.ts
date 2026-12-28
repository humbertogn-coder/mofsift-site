/** Before a deployment: do the links to other sites open? Needs the network. `npm run build` first. */
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../dist/", import.meta.url);
const pages = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith(".html"));
const links = new Map<string, string>();
for (const page of pages)
  for (const [, href] of readFileSync(new URL(page, root), "utf8").matchAll(/<a [^>]*href="(https:[^"#]+)/g)) if (!links.has(href)) links.set(href, page);
let bad = 0;
for (const [href, page] of links) {
  const status = await fetch(href, { redirect: "follow", signal: AbortSignal.timeout(20_000) }).then((r) => r.status, (e) => String(e));
  if (status !== 200) {
    bad++;
    console.log(`${status}  ${href}  (${page})`);
  }
}
console.log(`${links.size} links, ${bad} did not open`);
process.exit(bad ? 1 : 0);
