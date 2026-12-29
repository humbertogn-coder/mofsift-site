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
npm run check              # types, the configuration, the copied files
npm test                   # demo against the exported bundle, links of the documentation, states of a release
npx playwright install chromium
npm run test:e2e           # the built site at 390, 768 and 1440 pixels: links, keyboard, contrast, no WebGL, no JavaScript
```

## Where the content comes from

| What | Source | How to renew it |
|---|---|---|
| `src/content/docs/` | `docs/` of one commit of mofsift, the pages listed in `scripts/docs-pages.ts` | `npm run sync-docs -- --source ../mofsift --rev COMMIT` |
| `src/data/benchmarks.json` | result files of the same commit | `node scripts/build-benchmarks.ts --source ../mofsift --rev COMMIT` |
| `src/data/demo.json`, `public/demo/` | a real run of mofsift on its four example structures | `python scripts/build_demo.py --out .` (mofsift with `relax,zeo,xtb`; Linux; minutes) |
| `public/demo/png/`, `src/assets/`, `public/social.png` | the 3D view of the built site | `npm run build && node scripts/snapshots.ts`, then build again |
| `public/recipes/` | written for the site and run as they are | by hand |

Do not edit the copies. A change of a number or a warning shows in the diff: read it before you commit it. A test fails when
documentation and benchmarks come from different commits.

## What the site says about versions

`site.config.json` decides every install command, citation, version and link to PyPI or a DOI. `null` means that the thing does
not exist, and the site then says nothing of it. After a release:

1. Check that the release, the package and the DOIs open. Then set `state` to `released` and fill `release`: `version`, `date`
   and `githubReleaseUrl` always; `pypiUrl`, `versionDoi` and `conceptDoi` when they exist.
2. Set `verifiedCommit` and `verifiedOn` to the commit of the tag and the day its tests were green.
3. Renew documentation, benchmarks and demo from that tag, and run all checks. `npm run check` refuses half a release, the DOI of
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

- Without `SITE_URL` (and with `siteUrl` empty in `site.config.json`) every page asks search engines to stay away, and there is no
  canonical address. Previews of other branches ask the same even with it.
- `public/_headers` sets a content security policy that forbids code from elsewhere. The tests run under the same policy.
- To go back, choose the last good deployment in the dashboard of the Worker and roll back to it, or revert the commit.
- Any other static host works, Cloudflare Pages included (output directory `dist`). It has to serve `404.html` for unknown addresses.

Before the first deployment: the commit of mofsift named in `src/data/docs-source.json` must be on GitHub, or links to new files
lead nowhere. `node scripts/check-links.ts` asks GitHub.

## Licence

MIT, as mofsift. What the site redistributes (3Dmol.js, IBM Plex, the example structures): `public/licences.txt`.
