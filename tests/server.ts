/** A small static server for dist/, with the headers of public/_headers, so that tests run under the same policy. */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".woff": "font/woff", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".cif": "chemical/x-cif", ".csv": "text/csv", ".zip": "application/zip",
};

export function headersOf(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  let all = false;
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) all = line.trim() === "/*";
    else if (all && line.includes(":")) headers[line.slice(0, line.indexOf(":")).trim()] = line.slice(line.indexOf(":") + 1).trim();
  }
  return headers;
}

export function serve(port: number): Promise<{ url: string; close: () => void }> {
  const headers = headersOf(readFileSync(join(root, "_headers"), "utf8"));
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url!, "http://x").pathname);
    let file = normalize(join(root, path));
    if (!file.startsWith(root)) return void response.writeHead(400).end();
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith("/")) return void response.writeHead(308, { Location: `${path}/` }).end();
      file = join(file, "index.html");
    }
    const found = existsSync(file) && statSync(file).isFile();
    const body = readFileSync(found ? file : join(root, "404.html"));
    response.writeHead(found ? 200 : 404, { ...headers, "Content-Type": found ? (TYPES[extname(file)] ?? "application/octet-stream") : TYPES[".html"] });
    response.end(body);
  });
  return new Promise((done) =>
    server.listen(port, "127.0.0.1", () => {
      const address = server.address() as { port: number };
      done({ url: `http://127.0.0.1:${address.port}`, close: () => server.close() });
    }),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await serve(Number(process.env.PORT ?? 4322));
  console.log(url);
}
