// Draws the still maps for the start screens: `npm run thumbs`, or `npm run thumbs -- fly-sfo` for some. Run it after changing
// shared/featured.ts. Needs the network and a Chromium (PW_CHROMIUM, as for the browser tests).
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import type { StyleSpecification } from "maplibre-gl";
import { FEATURED, FLIGHT_STILLS, STILL, TRAIN_STILLS } from "../../shared/featured.ts";
import { recolor, STYLE_URL } from "../../web/src/basemap.ts";

const root = join(import.meta.dirname, "../..");
const maplibre = join(root, "node_modules/maplibre-gl/dist");
const page = `<!doctype html><link rel="stylesheet" href="/maplibre-gl.css"><style>body{margin:0}#map{width:${STILL.width}px;height:${STILL.height}px}</style><div id="map"></div>`;

const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM && { executablePath: process.env.PW_CHROMIUM }), args: ["--enable-unsafe-swiftshader"] });
try {
  const tab = await browser.newPage({ viewport: STILL, deviceScaleFactor: 2 });
  // MapLibre has to come from a web address, so a made-up one serves it from node_modules.
  await tab.route("http://stills.test/**", async (route) => {
    const file = new URL(route.request().url()).pathname.slice(1);
    if (!file) return route.fulfill({ contentType: "text/html", body: page });
    const type = file.endsWith(".css") ? "text/css" : "text/javascript";
    return route.fulfill({ contentType: type, body: await readFile(join(maplibre, file)) });
  });
  await tab.goto("http://stills.test/");
  const style = recolor((await (await fetch(STYLE_URL)).json()) as StyleSpecification);
  const asked = process.argv.slice(2);
  for (const view of [...FEATURED, ...FLIGHT_STILLS, ...TRAIN_STILLS].filter((v) => !asked.length || asked.includes(v.id))) {
    // Routes go over the flight and train ones, with no room left for names.
    const bare = /^(?:fly|train)-/.test(view.id) ? { ...style, layers: style.layers.filter((layer) => layer.type !== "symbol") } : style;
    // A string, because it runs in the page and imports from there.
    const image = await tab.evaluate(`(async () => {
      const { Map } = await import("/maplibre-gl.mjs");
      const map = new Map({ container: "map", style: ${JSON.stringify(bare)}, center: [${view.lon}, ${view.lat}], zoom: ${view.zoom}, interactive: false, attributionControl: false, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true } });
      await new Promise((done, failed) => { map.once("idle", done); map.once("error", (e) => failed(e.error)); });
      const data = map.getCanvas().toDataURL("image/webp", 0.82);
      map.remove();
      return data;
    })()`) as string;
    const bytes = Buffer.from(image.slice(image.indexOf(",") + 1), "base64");
    await writeFile(join(root, "web/public/places", `${view.id}.webp`), bytes);
    console.log(view.id, bytes.length);
  }
} finally {
  await browser.close();
}
