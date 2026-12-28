import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { convert, excerpt, headingIds, search, sections } from "../../src/lib/docs.ts";
import { PAGES } from "../../scripts/docs-pages.ts";

const options = {
  slug: "a",
  pages: new Set(["a", "b"]),
  anchors: new Map([["a", new Set(["one"])], ["b", new Set(["two-words"])]]),
  exists: (path: string) => ["docs/c.md", "README.md", "docs/new.md", "examples"].includes(path),
  onGithub: (path: string) => path !== "docs/new.md",
  repository: "https://github.com/x/y",
};

test("links go to the site, to GitHub, or are only text", () => {
  const { title, body, unresolved } = convert(
    "# The `title`\n\n[b](b.md#two-words) [self](#one) [c](c.md) [top](../README.md#x) [dir](../examples) [new](new.md) [web](https://z.org)\n\n```\n[no](b.md)\n```\n<!-- mark -->\n",
    options,
  );
  assert.equal(title, "The title");
  for (const wanted of ["[b](/docs/b/#two-words)", "[self](#one)", "[c](https://github.com/x/y/blob/main/docs/c.md)", "[top](https://github.com/x/y/blob/main/README.md#x)", "[dir](https://github.com/x/y/tree/main/examples)", " new ", "[web](https://z.org)", "[no](b.md)"]) {
    assert.ok(body.includes(wanted), wanted);
  }
  assert.ok(!body.includes("mark"));
  assert.deepEqual(unresolved, []);
});

test("a link to nothing is reported", () => {
  const { unresolved } = convert("# t\n[x](gone.md) [y](b.md#gone)", options);
  assert.equal(unresolved.length, 2);
});

test("headings get the anchors that GitHub gives them", () => {
  const ids = headingIds("# A\n## `ms.screen(source, ...)`\n## What? Really!\n## What? Really!\n```\n## no\n```\n### [Link](x) text");
  assert.deepEqual([...ids], ["a", "msscreensource-", "what-really", "what-really-1", "link-text"]);
});

test("the search wants every word and puts headings first", () => {
  const all = sections("p", "Pores", "Zeo++ gives a diameter.\n\n## The pore limiting diameter\n\npld is in angstrom\n\n```\ncode pld\n```\n## Other\n\nThe pld again, a diameter.");
  assert.equal(search(all, "diameter pld")[0].heading, "The pore limiting diameter");
  assert.equal(search(all, "diameter nothing").length, 0);
  assert.equal(search(all, "  ").length, 0);
  assert.ok(excerpt(all[1], "angstrom").includes("angstrom"));
});

test("the copied pages are the curated ones and hold no working notes", () => {
  const folder = new URL("../../src/content/docs/", import.meta.url);
  const files = readdirSync(folder).filter((f) => f.endsWith(".md"));
  assert.deepEqual(files.map((f) => f.slice(0, -3)).sort(), PAGES.map((p) => p.slug).sort());
  for (const file of files) {
    const text = readFileSync(new URL(file, folder), "utf8");
    assert.ok(!/docs\/development|\/home\/|C:\\Users|<<<<<<</.test(text), file);
    assert.ok(!/\]\((?!https?:|\/docs\/|#|mailto:)/.test(text.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "")), `${file}: a relative link is left`);
  }
});
