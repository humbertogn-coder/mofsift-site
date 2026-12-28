import { demo } from "../lib/demo.ts";
export const GET = () => new Response(JSON.stringify(demo), { headers: { "Content-Type": "application/json" } });
