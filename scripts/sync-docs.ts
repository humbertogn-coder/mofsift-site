/**
 * Copies the pages of the documentation from one commit of mofsift.
 *
 *     npm run sync-docs -- --source ../mofsift --rev HEAD
 *
 * The files are read from the commit, not from the working tree, so the copy is what the commit holds. The copy is
 * committed here: a change of a number or of a warning shows in the diff. Nothing is fetched from the network.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { convert, headingIds } from "../src/lib/docs.ts";
import { PAGES } from "./docs-pages.ts";

const { values } = parseArgs({
  options: {
    source: { type: "string", default: "../mofsift" },
    rev: { type: "string", default: "HEAD" },
    public: { type: "string", default: "origin/main" },
  },
});
const git = (...args: string[]) =>
  execFileSync("git", ["-C", values.source!, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });

const commit = git("rev-parse", `${values.rev}^{commit}`).trim();
const tree = new Set(git("ls-tree", "-r", "--name-only", commit).split("\n"));
const onGithub = new Set(git("ls-tree", "-r", "--name-only", values.public!).split("\n"));
const version = /__version__ = "([^"]+)"/.exec(git("show", `${commit}:src/mofsift/__init__.py`))![1];
const { repository } = JSON.parse(readFileSync(new URL("../site.config.json", import.meta.url), "utf8"));

const target = new URL("../src/content/docs/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const file of readdirSync(target)) if (file.endsWith(".md")) rmSync(new URL(file, target));

const texts = new Map(PAGES.map((p) => [p.slug, git("show", `${commit}:docs/${p.slug}.md`)]));
const anchors = new Map([...texts].map(([slug, text]) => [slug, headingIds(text)]));
const complaints: string[] = [];
const record = [];
for (const page of PAGES) {
  const { title, body, unresolved } = convert(texts.get(page.slug)!, {
    slug: page.slug,
    pages: new Set(PAGES.map((p) => p.slug)),
    anchors,
    exists: (path) => tree.has(path) || [...tree].some((t) => t.startsWith(`${path.replace(/\/$/, "")}/`)),
    onGithub: (path) => onGithub.has(path) || [...onGithub].some((t) => t.startsWith(`${path.replace(/\/$/, "")}/`)),
    repository,
  });
  complaints.push(...unresolved.map((u) => `${page.slug}: ${u}`));
  const source = `docs/${page.slug}.md`;
  const front = [
    "---",
    `title: ${JSON.stringify(title)}`,
    `group: ${JSON.stringify(page.group)}`,
    ...(page.maturity ? [`maturity: ${JSON.stringify(page.maturity)}`] : []),
    `order: ${PAGES.indexOf(page)}`,
    `source: ${source}`,
    `onGithub: ${onGithub.has(source)}`,
    "---",
    "",
    `<!-- Copied from ${source} of mofsift by scripts/sync-docs.ts. Change it there. -->`,
    "",
  ];
  writeFileSync(new URL(`${page.slug}.md`, target), front.join("\n") + body);
  record.push({ slug: page.slug, source, onGithub: onGithub.has(source) });
}
if (complaints.length) {
  console.error(complaints.join("\n"));
  process.exit(1);
}
const info = {
  commit,
  version,
  commitDate: git("show", "-s", "--format=%cs", commit).trim(),
  copiedOn: new Date().toLocaleDateString("sv"), // YYYY-MM-DD, local time
  origin: repository,
  pages: record,
};
writeFileSync(new URL("../src/data/docs-source.json", import.meta.url), JSON.stringify(info, null, 2) + "\n");
console.log(`${record.length} pages from ${commit.slice(0, 12)} (mofsift ${version})`);
