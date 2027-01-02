import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";
import type { RoutesFile } from "../shared/packed.ts";
import { GOOGLE_KEY } from "../shared/google.ts";
import { appFiles, flightsForApp, trainsForApp } from "../tools/site/app.ts";
import { climateFiles } from "../tools/site/climate.ts";
import { packCommittedFlights } from "../tools/site/flights.ts";
import { countryName } from "./src/trains/net.ts";
import { NEXT, nextLook, origins, SAVED, TRACK } from "../tools/site/next.ts";
import { PAID, paidFiles, WITHOUT_LICENSE } from "../tools/site/paid.ts";
import { packCommittedTrains } from "../tools/site/trains.ts";
import { featured, packCommitted } from "../tools/site/pack.ts";

/**
 * Serves the packed data at /data/<version>/. The version is a hash of the data, so a page never
 * mixes one week's list of places with another week's hotels. Hotels, flights and trains have one each.
 */
function packedData(): Plugin {
  // The browser tests build from a small fixed set, so that new data never breaks them.
  const folder = process.env.PINPOINTS_DATA;
  const hotels = packCommitted(folder);
  const flights = packCommittedFlights(folder);
  // The day the fixed set is from, so that its trains never get too old.
  const trains = packCommittedTrains(folder, process.env.PINPOINTS_TODAY, PAID ? WITHOUT_LICENSE : []);
  const sets = [{ version: hotels.version, files: new Map([...hotels.files, ["lights.json", hotels.lights] as const]) }, ...(flights ? [flights] : []), ...(trains ? [{ version: trains.version, files: new Map([...trains.files, ...(trains.tracks ? [[trains.tracks.name, trains.tracks.body] as const] : [])]) }] : [])];
  return {
    name: "packed-data",
    config: () => ({ define: { __DATA__: JSON.stringify(`/data/${hotels.version}`), __FEATURED__: JSON.stringify(featured(hotels.files)), __FLIGHTS__: JSON.stringify(flights ? `/data/${flights.version}` : ""), __FLIGHTS_TO__: JSON.stringify(flights ? (JSON.parse(flights.files.get("routes.json")!) as RoutesFile).week[1] : ""), __ORIGINS__: JSON.stringify(NEXT && flights ? origins(flights.files) : []), __TRAINS__: JSON.stringify(trains ? `/data/${trains.version}` : ""), __TRAIN_FILES__: JSON.stringify([...(trains?.files.keys() ?? [])].filter((name) => name !== "towns.json")), __TRACKS__: JSON.stringify(trains?.tracks?.name ?? ""), __TRAIN_CREDITS__: JSON.stringify((trains?.credits ?? []).map(([cc, ...rest]) => [countryName(cc), ...rest])) } }),
    transformIndexHtml: (html, { bundle }) => ({
      html,
      // The two fonts every page starts with, which the browser would otherwise find only after the styles.
      tags: Object.keys(bundle ?? {}).filter((file) => /(figtree-latin-wght|gabarito-latin-600)-normal.*\.woff2$/.test(file)).map((file) => ({ tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", href: `/${file}`, crossorigin: true }, injectTo: "head" as const })),
    }),
    configureServer(server) {
      for (const { version, files } of sets) {
        server.middlewares.use(`/data/${version}`, (request, response, next) => {
          const body = files.get((request.url ?? "").slice(1).split("?")[0]!);
          if (!body) return next();
          response.setHeader("content-type", "application/json");
          response.end(body);
        });
      }
    },
    generateBundle() {
      for (const { version, files } of sets) for (const [name, source] of files) this.emitFile({ type: "asset", fileName: `data/${version}/${name}`, source });
      if (PAID) {
        for (const [fileName, source] of paidFiles()) this.emitFile({ type: "asset", fileName, source });
        // For the payment page.
        this.emitFile({ type: "asset", fileName: "icon.png", source: readFileSync(join(import.meta.dirname, `../mobile/assets/icon${NEXT ? ".next" : ""}.png`)) });
      }
      // Typical weather, which only Explore asks for.
      for (const [fileName, source] of climateFiles(folder)) this.emitFile({ type: "asset", fileName, source });
      // The iPhone app's own copies.
      for (const [fileName, source] of appFiles({ hotels, flights: flightsForApp(flights, folder), trains: trainsForApp(folder, process.env.PINPOINTS_TODAY) })) this.emitFile({ type: "asset", fileName, source });
    },
  };
}

export default defineConfig({
  // Set PINPOINTS_GOOGLE_KEY to try another key, or to an empty text to do without.
  define: { __GOOGLE_KEY__: JSON.stringify(process.env.PINPOINTS_GOOGLE_KEY ?? GOOGLE_KEY), __PAID__: JSON.stringify(PAID), __NEXT__: JSON.stringify(NEXT), __SAVED__: JSON.stringify(SAVED), __TRACK__: JSON.stringify(TRACK) },
  root: import.meta.dirname,
  publicDir: "public",
  plugins: [packedData(), ...(NEXT ? [nextLook()] : [])],
  server: { port: 5173, fs: { allow: [".."] } },
  preview: { port: 4173 },
  // MapLibre is most of it, loads on its own after the page, and can't be split further.
  worker: { format: "es" },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 1200, rolldownOptions: { input: ["index.html", "support.html", "privacy.html", "terms.html", "404.html", ...(PAID ? ["account.html"] : [])].map((page) => join(import.meta.dirname, page)) } },
});
