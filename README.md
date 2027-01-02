# The website of mofsift

Documentation, examples and a structure explorer for [mofsift](https://github.com/humbertogn-coder/mofsift). Static pages: no
server, no database, no account, no tracking, and nothing loaded from other sites. This repository is separate from mofsift
and from MOF Discovery Studio, and shares no deployment with either.

## Look at it

```bash
npm ci
npm run dev                # http://localhost:4321, changes appear at once
npm run build              # writes dist/
npm run preview            # serves dist/
```

Node.js 22.18 or newer. Without Node, a built `dist/` can be served by Python: `python -m http.server 4321 --directory dist`.
Opening the files directly does not work, because the pages use addresses from the root.

## Check it

```bash
npm run check              # types; one commit behind install commands, documentation, benchmarks, demo and recipes; checksums
npm test                   # the state of the explorer, the files for download, links of the documentation, states of a release
npm run test:build         # robots, sitemap and canonical addresses in production, in a preview and without an address
npx playwright install chromium
npm run build && npm run test:e2e   # the built site at 390, 768 and 1440 pixels: links, keyboard, contrast, no WebGL, no JavaScript
```

`tests/fixtures/reference.json` holds the values that readers are told about. When a new run changes one, find out why first.

## The explorer

`src/lib/explorer.ts` holds one state: filter, search, order, geometry and the selected ID. `next` makes the state after a
change and keeps the selection on a visible row, or empties it. `src/lib/explorer-page.ts` draws everything from it. Add no
second place that remembers a choice.

## Run a recipe

`scripts/recipes.py` writes the three files `public/recipes/01_...`, `02_...` and `03_...` from one set of parameters and the
commit of `site.config.json`. `npm test` compares the saved files; it calculates nothing. To calculate:

```bash
mkdir /tmp/try && cp public/recipes/02_geometry_and_xtb.py /tmp/try && cd /tmp/try
python 02_geometry_and_xtb.py       # in an environment made as its first lines say
python PATH_OF_THIS_REPOSITORY/scripts/compare_run.py mofsift_02_geometry_and_xtb
```

## Where the content comes from

| What | Source | How to renew it |
|---|---|---|
| `src/content/docs/` | `docs/` of one commit of mofsift, the pages listed in `scripts/docs-pages.ts` | `npm run sync-docs -- --source ../mofsift --rev COMMIT` |
| `src/data/benchmarks.json` | result files of the same commit | `node scripts/build-benchmarks.ts --source ../mofsift --rev COMMIT` |
| `public/recipes/0*.py` | `scripts/recipes.py` | `python scripts/recipes.py` |
| `src/data/demo.json`, `public/demo/` | what the three recipes wrote on the four example structures | `python scripts/build_demo.py --source ../mofsift --out .` (a clean checkout at `verifiedCommit`, installed with `relax,zeo,xtb`; Linux; minutes) |
| `public/demo/png/`, `src/assets/`, `public/social.png` | the 3D view of the built site | `npm run build && node scripts/snapshots.ts`, then make the files smaller (now 960 × 720 pixels, at most 90 KB) and build again. Not needed while the CIF files are the same |
| the other files of `public/recipes/` | written for the site and run as they are | by hand |

Do not edit the copies. A change of a number or a warning shows in the diff: read it before you commit it. `npm run check` fails
when a part comes from another commit than `verifiedCommit`, or a text names a commit that `otherCommits` does not explain.

**To move the site to a newer commit of mofsift**, which has to be on GitHub with green tests:

1. In `site.config.json` set `verifiedCommit` to it, and `verifiedOn` to the day of its test run.
2. `python scripts/recipes.py`, then the four renewals of the table, all from a clean checkout at that commit.
3. `git diff`: did a number change? Then find the reason before you touch `tests/fixtures/reference.json`.
4. All checks above.

## What the site says about versions

`site.config.json` decides every install command, citation, version and link to PyPI or a DOI. `null` means that the thing does
not exist, and the site then says nothing of it. After a release:

1. Check that the release, the package and the DOIs open. Then set `state` to `released` and fill `release`: `version`, `date`
   and `githubReleaseUrl` always; `pypiUrl`, `versionDoi` and `conceptDoi` when they exist.
2. Set `verifiedCommit` and `verifiedOn` to the commit of the tag and the day its tests were green.
3. Renew recipes, documentation, benchmarks and demo from that tag, and run all checks. `npm run check` refuses half a release, the DOI of
   the study in place of that of mofsift, and a demo of another version.

`benchmarksReviewed` becomes `true` when the authors have read `/benchmarks/` and agree. Until then the page says that it is a draft.

## Put it online

On Cloudflare Workers, as **a Worker of its own** made from this repository (Workers & Pages, "Create application"). Do not touch
the Worker of MOF Discovery Studio. `wrangler.jsonc` says what is published: the files of `dist/`, without any script.

| Setting (Settings, Build) | Value |
|---|---|
| Name of the Worker | `mofsift-site`; another name has to be written in `wrangler.jsonc` too |
| Production branch | `main` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Build variable | `SITE_URL` = `https://` and the address the site got, once search engines may show it |
| Node.js | from `.node-version` |

- **Now, during the review by the authors, `SITE_URL` is not set on purpose.** To let search engines in: Settings, Build, Build
  variables and secrets, add `SITE_URL` with the value `https://mofsift-site.humbertogn.workers.dev`, without a final slash, and
  build again. `/benchmarks/` stays out of the sitemap and asks not to be indexed until `benchmarksReviewed` is `true`.
- Without `SITE_URL` (and with `siteUrl` empty in `site.config.json`) every page asks search engines to stay away, and there is no
  canonical address. Previews of other branches ask the same even with it.
- `public/_headers` sets a content security policy that forbids code from elsewhere. The tests run under the same policy.
- To go back, choose the last good deployment in the dashboard of the Worker and roll back to it, or revert the commit.
- Any other static host works, Cloudflare Pages included (output directory `dist`). It has to serve `404.html` for unknown addresses.

Before the first deployment: the commit of mofsift named in `src/data/docs-source.json` must be on GitHub, or links to new files
lead nowhere. `node scripts/check-links.ts` asks GitHub.

## Licence

MIT, as mofsift. What the site redistributes (3Dmol.js, IBM Plex, the example structures): `public/licences.txt`.
