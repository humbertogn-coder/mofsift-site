/** Everything that depends on whether mofsift has been released. One file, `site.config.json`, decides it all. */

export interface Release {
  version: string | null;
  date: string | null;
  pypiUrl: string | null;
  githubReleaseUrl: string | null;
  conceptDoi: string | null;
  versionDoi: string | null;
}

export interface SiteConfig {
  siteUrl: string | null;
  state: string;
  repository: string;
  developmentVersion: string;
  /** The commit of every install command, recipe and citation: public, and its test run on GitHub was green. */
  verifiedCommit: string;
  /** The day of that test run. */
  verifiedOn: string;
  /** Commits that the site may name for another reason, and the reason. First seven digits. */
  otherCommits: Record<string, string>;
  release: Release;
  title: string;
  /** The authors have read the page /benchmarks/ and agree with it. Until then it says so and is not indexed. */
  benchmarksReviewed: boolean;
  authors: { family: string; given: string }[];
}

/** The DOI of the DFT data of the reference study. It is not a DOI of mofsift. */
export const STUDY_DOI = "10.5281/zenodo.25618593";

const DOI = /^10\.\d{4,9}\/\S+$/;

/** What is wrong with a configuration, in words. An empty list means that the site may be built. */
export function problems(config: SiteConfig): string[] {
  const found: string[] = [];
  const r = config.release;
  if (!/^[0-9a-f]{40}$/.test(config.verifiedCommit)) found.push("verifiedCommit must be a full commit hash");
  if (!["development", "released"].includes(config.state)) found.push("state must be development or released");
  if (config.state === "development") {
    for (const [key, value] of Object.entries(r)) {
      if (value !== null) found.push(`release.${key} is set, but the state is development`);
    }
  } else {
    if (!r.version || /dev/.test(r.version)) found.push("a release needs a version that is not a development version");
    if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) found.push("a release needs a date, YYYY-MM-DD");
    if (!r.githubReleaseUrl) found.push("a release needs the address of the release on GitHub");
  }
  for (const key of ["conceptDoi", "versionDoi"] as const) {
    const doi = r[key];
    if (doi === null) continue;
    if (!DOI.test(doi)) found.push(`release.${key} is not a DOI (10.xxxx/...), without https://doi.org/`);
    if (doi === STUDY_DOI) found.push(`release.${key} is the DOI of the data of the study, not of mofsift`);
  }
  if (r.conceptDoi && r.conceptDoi === r.versionDoi) found.push("the two DOIs must differ: one is general, one of the version");
  if (r.pypiUrl && !r.pypiUrl.startsWith("https://pypi.org/project/mofsift")) found.push("release.pypiUrl is not the page of mofsift on PyPI");
  if (config.siteUrl && !/^https:\/\/[^/]+$/.test(config.siteUrl)) found.push("siteUrl must look like https://host, without a final slash");
  return found;
}

/**
 * What the site holds that was made from another commit than the one it tells people to install. `made` maps a part of the
 * site to the commit it says it comes from.
 */
export function mixedCommits(config: SiteConfig, made: Record<string, string>): string[] {
  return Object.entries(made)
    .filter(([, commit]) => commit !== config.verifiedCommit)
    .map(([part, commit]) => `${part} is from ${String(commit).slice(0, 7)}, and the site installs ${config.verifiedCommit.slice(0, 7)}: make it again from that commit`);
}

/** Commits in a text that are neither the one to install nor explained in `otherCommits`. */
export function strayCommits(config: SiteConfig, text: string): string[] {
  const named = [...text.matchAll(/\b[0-9a-f]{40}\b|(?<=`)[0-9a-f]{7}(?=`)|(?<=\/commit\/)[0-9a-f]{7,40}|(?<=\bcommit )[0-9a-f]{7,40}\b/g)].map((m) => m[0]);
  return [...new Set(named)].filter((c) => !config.verifiedCommit.startsWith(c) && !(c.slice(0, 7) in config.otherCommits));
}

/** Pages that search engines may not see even when the address of the site is known. */
export function drafts(config: SiteConfig): string[] {
  return config.benchmarksReviewed ? [] : ["/benchmarks/"];
}

/** Whether this is a build of another branch than main, on Cloudflare Workers or Pages. */
export function isPreview(env: Record<string, string | undefined>): boolean {
  const branch = env.WORKERS_CI_BRANCH ?? env.CF_PAGES_BRANCH;
  return branch !== undefined && branch !== "main";
}

export interface Install {
  /** Where the commands take mofsift from. */
  from: "pypi" | "source";
  /** What the reader sees next to the version. */
  label: string;
  unix: string;
  windows: string;
  extras: string;
}

/** The commands shown on every page. PyPI appears only when its address has been written down. */
export function install(config: SiteConfig): Install {
  const { release } = config;
  if (release.pypiUrl && release.version) {
    const wanted = `mofsift==${release.version}`;
    return {
      from: "pypi",
      label: `version ${release.version}`,
      unix: `python -m venv .venv\nsource .venv/bin/activate\npython -m pip install "${wanted}"\nmofsift --version`,
      windows: `python -m venv .venv\n.\\.venv\\Scripts\\Activate.ps1\npython -m pip install "${wanted}"\nmofsift --version`,
      extras: `python -m pip install "mofsift[relax,zeo,xtb]==${release.version}"`,
    };
  }
  const ref = release.version ? `v${release.version}` : config.verifiedCommit;
  const get = `git clone ${config.repository}.git\ncd mofsift\ngit checkout ${ref}\npython -m venv .venv`;
  return {
    from: "source",
    label: release.version ? `version ${release.version}` : `in development, commit ${config.verifiedCommit.slice(0, 7)}`,
    unix: `${get}\nsource .venv/bin/activate\npython -m pip install .\nmofsift --version`,
    windows: `${get}\n.\\.venv\\Scripts\\Activate.ps1\npython -m pip install .\nmofsift --version`,
    extras: `python -m pip install ".[relax,zeo,xtb]"`,
  };
}

function names(config: SiteConfig): string {
  const parts = config.authors.map((a) => `${a.given.replace(/([A-Z])[a-z]+/g, "$1.")} ${a.family}`);
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** The citation, as text and as BibTeX. Before a DOI exists it names the repository and the commit. */
export function citation(config: SiteConfig): { provisional: boolean; text: string; bibtex: string } {
  const { release } = config;
  const doi = release.versionDoi;
  const version = release.version ?? config.developmentVersion;
  const year = (release.date ?? config.verifiedOn).slice(0, 4);
  const where = doi
    ? `https://doi.org/${doi}`
    : `${config.repository}, ${release.version ? `release v${version}` : `commit ${config.verifiedCommit}`}`;
  const text = `${names(config)}. ${config.title}. Version ${version} (${year}). ${where}.`;
  const authors = config.authors.map((a) => `${a.family}, ${a.given}`.replace(/^(\S+ \S.*), /, "{$1}, ")).join(" and ");
  const lines = [
    `@software{mofsift_${version.replace(/\W/g, "_")},`,
    `  author  = {${authors}},`,
    `  title   = {{${config.title.replace("–", "--")}}},`,
    `  year    = {${year}},`,
    `  version = {${version}},`,
    doi ? `  doi     = {${doi}},` : `  note    = {Commit ${config.verifiedCommit}},`,
    `  url     = {${doi ? `https://doi.org/${doi}` : config.repository}}`,
    "}",
  ];
  return { provisional: !doi, text, bibtex: lines.join("\n") };
}
