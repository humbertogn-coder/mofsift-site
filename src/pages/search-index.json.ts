import { getCollection } from "astro:content";
import { sections } from "../lib/docs.ts";

export async function GET() {
  const pages = (await getCollection("docs")).sort((a, b) => a.data.order - b.data.order);
  const all = pages.flatMap((p) => sections(p.id, p.data.title, p.body ?? ""));
  return new Response(JSON.stringify(all), { headers: { "Content-Type": "application/json" } });
}
