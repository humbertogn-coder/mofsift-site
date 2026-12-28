import type { APIRoute } from "astro";
export const GET: APIRoute = ({ site }) => {
  const preview = process.env.CF_PAGES_BRANCH !== undefined && process.env.CF_PAGES_BRANCH !== "main";
  const body = site && !preview ? `User-agent: *\nAllow: /\nSitemap: ${new URL("/sitemap.xml", site).href}\n` : "User-agent: *\nDisallow: /\n";
  return new Response(body);
};
