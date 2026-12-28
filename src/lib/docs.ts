/** Turning a page of the repository into a page of the site: title, links, and the sections for the search. */

export interface ConvertOptions {
  slug: string;
  pages: Set<string>;
  anchors: Map<string, Set<string>>;
  exists: (path: string) => boolean;
  onGithub: (path: string) => boolean;
  repository: string;
}

/** The anchor GitHub and Astro give to a heading. */
export function anchorOf(heading: string): string {
  return heading
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, "")
    .replace(/ /g, "-");
}

function outsideCode(text: string, change: (part: string) => string): string {
  return text
    .split(/(^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$)/m)
    .map((part, i) => (i % 2 ? part : change(part)))
    .join("");
}

export function headingIds(text: string): Set<string> {
  const ids = new Set<string>();
  const seen = new Map<string, number>();
  outsideCode(text, (part) => {
    for (const match of part.matchAll(/^#{1,6} (.+)$/gm)) {
      const base = anchorOf(match[1]);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      ids.add(n ? `${base}-${n}` : base);
    }
    return part;
  });
  return ids;
}

function resolve(from: string, link: string): string {
  const parts = from.split("/").slice(0, -1);
  for (const step of link.split("/")) {
    if (step === "..") parts.pop();
    else if (step !== "." && step !== "") parts.push(step);
  }
  return parts.join("/");
}

/** Title, body without the title, and the links that lead nowhere. */
export function convert(text: string, options: ConvertOptions): { title: string; body: string; unresolved: string[] } {
  const unresolved: string[] = [];
  const title = /^# (.+)$/m.exec(text)?.[1].replace(/`/g, "") ?? options.slug;
  let body = text.replace(/^# .+\n+/, "");
  body = outsideCode(body, (part) =>
    part.replace(/<!--[\s\S]*?-->\n?/g, "").replace(/\[((?:[^\[\]]|\[[^\]]*\])*)\]\(([^)\s]+)\)/g, (whole, label, link) => {
      if (/^(https?:|mailto:)/.test(link)) return whole;
      const [path, anchor] = link.split("#");
      const file = path === "" ? `docs/${options.slug}.md` : resolve(`docs/${options.slug}.md`, path);
      const slug = /^docs\/([\w-]+)\.md$/.exec(file)?.[1];
      if (slug && options.pages.has(slug)) {
        if (anchor && !options.anchors.get(slug)?.has(anchor)) unresolved.push(`no heading #${anchor} in ${file}`);
        const hash = anchor ? `#${anchor}` : "";
        return path === "" ? `[${label}](${hash})` : `[${label}](/docs/${slug}/${hash})`;
      }
      if (!options.exists(file)) {
        unresolved.push(`${link} does not exist`);
        return whole;
      }
      // A file that is new in this commit is not on GitHub until the commit is; its name stays, without a link.
      if (!options.onGithub(file)) return label;
      const kind = /\.\w+$/.test(file) ? "blob" : "tree";
      return `[${label}](${options.repository}/${kind}/main/${file}${anchor ? `#${anchor}` : ""})`;
    }),
  );
  return { title, body, unresolved };
}

export interface Section {
  page: string;
  slug: string;
  heading: string;
  anchor: string;
  text: string;
}

/** A page cut at its headings, as plain text. */
export function sections(slug: string, page: string, markdown: string): Section[] {
  const out: Section[] = [{ page, slug, heading: page, anchor: "", text: "" }];
  let code = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*```/.test(line)) {
      code = !code;
      continue;
    }
    const heading = code ? null : /^#{2,4} (.+)$/.exec(line);
    if (heading) {
      out.push({ page, slug, heading: heading[1].replace(/[`*]/g, ""), anchor: anchorOf(heading[1]), text: "" });
    } else {
      out[out.length - 1].text += ` ${line}`;
    }
  }
  for (const s of out) {
    s.text = s.text
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[|`*]|:?-{3,}:?/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return out.filter((s) => s.text || s.anchor);
}

/** Sections that hold every word of the query, the best first: words in a heading count most. */
export function search(all: Section[], query: string, limit = 12): Section[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: [number, number, Section][] = [];
  all.forEach((section, i) => {
    const heading = section.heading.toLowerCase();
    const page = section.page.toLowerCase();
    const text = section.text.toLowerCase();
    let score = 0;
    for (const word of words) {
      const here = (heading.includes(word) ? 8 : 0) + (page.includes(word) ? 3 : 0) + Math.min(text.split(word).length - 1, 4);
      if (!here) return;
      score += here;
    }
    scored.push([score, i, section]);
  });
  scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  return scored.slice(0, limit).map(([, , section]) => section);
}

/** A few words around the first hit. */
export function excerpt(section: Section, query: string, width = 150): string {
  const word = query.toLowerCase().split(/\s+/).filter(Boolean)[0] ?? "";
  const at = section.text.toLowerCase().indexOf(word);
  const start = Math.max(0, at - 50);
  const cut = section.text.slice(start, start + width);
  return `${start > 0 ? "… " : ""}${cut}${start + width < section.text.length ? " …" : ""}`;
}
