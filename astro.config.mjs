import { defineConfig } from "astro/config";
import site from "./site.config.json" with { type: "json" };

// The production address is known only after the first deployment. Until it is written in site.config.json
// (or given as SITE_URL), pages carry no canonical address and ask search engines to stay away.
const address = process.env.SITE_URL || site.siteUrl || undefined;

/** A wide table scrolls in a box of its own, and the box can be reached with the keyboard. */
function scrollingTables() {
  const empty = (node) => (node.type === "text" ? !node.value.trim() : (node.children ?? []).every(empty));
  const visit = (node) => {
    node.children?.forEach((child, i) => {
      if (child.type === "element" && child.tagName === "th" && empty(child)) child.tagName = "td"; // a corner, not a header
      if (child.type === "element" && child.tagName === "table") {
        node.children[i] = {
          type: "element",
          tagName: "div",
          properties: { className: ["table-scroll"], tabIndex: 0, role: "group", ariaLabel: "Table" },
          children: [child],
        };
      }
      visit(child);
    });
  };
  return visit;
}

export default defineConfig({
  site: address,
  output: "static",
  // The default drops a space where a line ends before a link.
  compressHTML: false,
  trailingSlash: "always",
  build: { format: "directory", inlineStylesheets: "never" },
  // Scripts and data stay in files, so that the content security policy can forbid inline code.
  vite: { build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 700 } },
  markdown: { shikiConfig: { theme: "github-light-high-contrast" }, rehypePlugins: [scrollingTables] },
});
