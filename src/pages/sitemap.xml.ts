import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
/** Empty until the address of the site is known: a sitemap needs full addresses. */
export const GET: APIRoute = async ({ site }) => {
  const docs = (await getCollection("docs")).map((p) => `/docs/${p.id}/`);
  const paths = ["/", "/start/", "/docs/", "/examples/", "/explorer/", "/benchmarks/", "/releases/", "/cite/", "/about/", ...docs];
  const urls = site ? paths.map((p) => `  <url><loc>${new URL(p, site).href}</loc></url>\n`).join("") : "";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`, {
    headers: { "Content-Type": "application/xml" },
  });
};
