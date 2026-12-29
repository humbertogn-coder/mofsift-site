import type { APIRoute } from "astro";
import { isPreview } from "../lib/site.ts";
export const GET: APIRoute = ({ site }) => {
  const preview = isPreview(process.env);
  const body = site && !preview ? `User-agent: *\nAllow: /\nSitemap: ${new URL("/sitemap.xml", site).href}\n` : "User-agent: *\nDisallow: /\n";
  return new Response(body);
};
