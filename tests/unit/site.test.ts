import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { STUDY_DOI, citation, install, isPreview, mixedCommits, problems, strayCommits, type SiteConfig } from "../../src/lib/site.ts";

const config: SiteConfig = JSON.parse(readFileSync(new URL("../../site.config.json", import.meta.url), "utf8"));
const before: SiteConfig = { ...config, state: "development", release: { version: null, date: null, pypiUrl: null, githubReleaseUrl: null, conceptDoi: null, versionDoi: null } };
// Invented on purpose, to test what happens after a release. No page shows it.
const after: SiteConfig = {
  ...config,
  state: "released",
  release: { version: "9.9.9", date: "2099-01-02", pypiUrl: "https://pypi.org/project/mofsift/9.9.9/", githubReleaseUrl: "https://example.org/r", conceptDoi: "10.5555/a.1", versionDoi: "10.5555/a.2" },
};

test("the configuration of the site is consistent", () => assert.deepEqual(problems(config), []));

test("before a release nothing speaks of PyPI or a DOI", () => {
  assert.deepEqual(problems(before), []);
  const how = install(before);
  assert.equal(how.from, "source");
  for (const text of [how.unix, how.windows]) {
    assert.ok(text.includes(`git checkout ${config.verifiedCommit}`));
    assert.ok(!/pip install "?mofsift/.test(text));
  }
  const cite = citation(before);
  assert.ok(cite.provisional && cite.text.includes(config.verifiedCommit));
  assert.ok(!/doi/i.test(cite.text + cite.bibtex));
});

test("after a release the same functions give the package and the DOI of the version", () => {
  assert.deepEqual(problems(after), []);
  assert.ok(install(after).unix.includes('pip install "mofsift==9.9.9"'));
  const cite = citation(after);
  assert.ok(!cite.provisional);
  assert.ok(cite.bibtex.includes("doi     = {10.5555/a.2}") && cite.text.endsWith("https://doi.org/10.5555/a.2."));
  assert.ok(cite.text.includes("(2099)") && !cite.text.includes(config.verifiedCommit));
});

test("a release on GitHub that is not yet on PyPI installs from its tag", () => {
  const only = { ...after, release: { ...after.release, pypiUrl: null } };
  assert.deepEqual(problems(only), []);
  assert.ok(install(only).unix.includes("git checkout v9.9.9"));
});

test("half a release, a wrong DOI and an old DOI are refused", () => {
  const change = (release: object, state = "released") => problems({ ...after, state, release: { ...after.release, ...release } });
  assert.ok(change({}, "development").length >= 5);
  assert.ok(change({ version: "0.1.0.dev0" }).length);
  assert.ok(change({ conceptDoi: STUDY_DOI })[0].includes("data of the study"));
  assert.ok(change({ versionDoi: "https://doi.org/10.5555/a.2" }).length);
  assert.ok(change({ versionDoi: "10.5555/a.1" }).length);
  assert.ok(problems({ ...after, siteUrl: "http://x.org/" }).length);
});

test("the citation keeps the authors, their order and compound names", () => {
  const { text, bibtex } = citation(before);
  assert.ok(text.startsWith("C. H. Guerrero Navarro, M. Ghotbi and P. B. Balbuena. mofsift: "));
  assert.ok(bibtex.includes("author  = {{Guerrero Navarro}, C. H. and Ghotbi, Maryam and Balbuena, Perla B.}"));
});

test("only a build of another branch is a preview", () => {
  assert.ok(!isPreview({}) && !isPreview({ WORKERS_CI_BRANCH: "main" }) && !isPreview({ CF_PAGES_BRANCH: "main" }));
  assert.ok(isPreview({ WORKERS_CI_BRANCH: "draft" }) && isPreview({ CF_PAGES_BRANCH: "draft" }));
});

test("Cloudflare gets the built files and no script, under a name of its own", () => {
  const text = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8");
  const wrangler = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
  assert.deepEqual(wrangler.assets, { directory: "./dist", not_found_handling: "404-page" });
  assert.ok(!("main" in wrangler) && wrangler.name !== "mof-discovery-studio");
});

test("parts made from another commit, and commits nobody explained, are found", () => {
  const here = config.verifiedCommit;
  assert.deepEqual(mixedCommits(config, { docs: here, demo: here }), []);
  assert.match(mixedCommits(config, { docs: here, demo: "f".repeat(40) })[0], /^demo is from fffffff/);
  assert.deepEqual(strayCommits(config, `git checkout ${here} and \`${here.slice(0, 7)}\``), []);
  assert.deepEqual(strayCommits(config, `see \`${Object.keys(config.otherCommits)[0]}\``), []);
  assert.deepEqual(strayCommits(config, `git checkout ${"a".repeat(40)}, commit abcdef1, https://x/commit/1234567`), ["a".repeat(40), "abcdef1", "1234567"]);
  assert.deepEqual(strayCommits(config, "sha256 " + "a".repeat(64)), []);
});
