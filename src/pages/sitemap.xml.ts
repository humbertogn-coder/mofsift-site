import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import config from "../../site.config.json";
import { drafts, isPreview, type SiteConfig } from "../lib/site.ts";
/** Empty until the address of the site is known, because a sitemap needs full addresses, and in a preview. Drafts are left out. */
export const GET: APIRoute = async ({ site }) => {
  const docs = (await getCollection("docs")).map((p) => `/docs/${p.id}/`);
  const all = ["/", "/start/", "/docs/", "/examples/", "/explorer/", "/benchmarks/", "/releases/", "/cite/", "/about/", ...docs];
  const paths = all.filter((p) => !drafts(config as SiteConfig).includes(p));
  const urls = site && !isPreview(process.env) ? paths.map((p) => `  <url><loc>${new URL(p, site).href}</loc></url>\n`).join("") : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`, {
    headers: { "Content-Type": "application/xml" },
  });
};
