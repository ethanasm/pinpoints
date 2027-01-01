// Measures a built site, to compare a change with what was there before: how much a first visit downloads, how long
// until its first answer, and how many of its requests would reach the Worker. Results depend on the machine, so compare only runs from one.
//
//   npm run build && node tools/site/baseline.ts [web/dist] [times]
//
// The map's tiles and Google are left out, so that only the site itself counts. Downloads are as Brotli makes them.
import { chromium } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

const folder = process.argv[2] ?? join(import.meta.dirname, "../../web/dist");
const times = Number(process.argv[3] ?? 5);
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp" };
/** What worker/wrangler.jsonc sends to the Worker first. Everything else is a file, which costs nothing. */
const atWorker = (path: string) => ["/", "/index.html", "/account", "/account.html"].includes(path) || path.startsWith("/api/");

const packed = new Map<string, Buffer>();
const server = createServer((request, response) => {
  const path = new URL(request.url!, "http://localhost").pathname;
  const file = join(folder, path === "/" ? "index.html" : path);
  if (!existsSync(file)) return void response.writeHead(404).end();
  const type = TYPES[extname(file)] ?? "application/octet-stream";
  const plain = /font|image\/(?!svg)/.test(type);
  if (!packed.has(file)) packed.set(file, plain ? readFileSync(file) : brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }));
  response.writeHead(200, { "content-type": type, ...(!plain && { "content-encoding": "br" }) }).end(packed.get(file));
});
await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
const site = `http://localhost:${(server.address() as { port: number }).port}`;

/** A first visit, and what has to be on screen before it is of use. */
const VISITS: [name: string, address: string, ready: string][] = [
  ["The start", "/", ".tries button"],
  ["Hotels, the start", "/?hotels", ".tries button"],
  ["Hotels in Maui", "/?in=maui-us-hi", ".panel .list button"],
  ["Flights from San Francisco", "/?fly=SFO", ".panel .list button"],
  ["Flights from San Francisco, Hyatt", "/?fly=SFO&chain=hyatt", ".panel .list button"],
  ["Trains from Paris", "/?train=paris-fr", ".panel .list button"],
];
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"], ...(process.env.PW_CHROMIUM && { executablePath: process.env.PW_CHROMIUM }) });
const rows = [];
for (const [visit, address, ready] of VISITS) {
  const [waits, sizes, asked, hits]: number[][] = [[], [], [], []];
  for (let i = 0; i < times; i++) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    let [bytes, requests, worker] = [0, 0, 0];
    await page.route((url) => url.origin !== site, (route) => route.abort());
    page.on("response", (answer) => {
      const { pathname, origin } = new URL(answer.url());
      if (origin !== site) return;
      requests++;
      if (atWorker(pathname)) worker++;
      bytes += packed.get(join(folder, pathname === "/" ? "index.html" : pathname))?.length ?? 0;
    });
    const began = performance.now();
    await page.goto(site + address, { waitUntil: "commit" });
    await page.locator(ready).first().waitFor();
    waits!.push(performance.now() - began);
    await page.waitForLoadState("networkidle");
    sizes!.push(bytes);
    asked!.push(requests);
    hits!.push(worker);
    await context.close();
  }
  rows.push({ visit, "ms to first answer": Math.round(middle(waits!)), "slowest ms": Math.round(Math.max(...waits!)), "KB in all": Math.round(middle(sizes!) / 1024), requests: middle(asked!), "at the Worker": middle(hits!) });
}
await browser.close();
server.close();
console.table(rows);
