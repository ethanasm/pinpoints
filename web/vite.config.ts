import { defineConfig, type Plugin } from "vite";
import { GOOGLE_KEY } from "../shared/google.ts";
import { appFiles } from "../tools/site/app.ts";
import { packCommittedFlights } from "../tools/site/flights.ts";
import { featured, packCommitted } from "../tools/site/pack.ts";

/**
 * Serves the packed data at /data/<version>/. The version is a hash of the data, so a page never
 * mixes one week's list of places with another week's hotels. Hotels and flights have one each.
 */
function packedData(): Plugin {
  // The browser tests build from a small fixed set, so that new data never breaks them.
  const folder = process.env.PINPOINTS_DATA;
  const hotels = packCommitted(folder);
  const flights = packCommittedFlights(folder);
  const sets = [hotels, ...(flights ? [flights] : [])];
  return {
    name: "packed-data",
    config: () => ({ define: { __DATA__: JSON.stringify(`/data/${hotels.version}`), __FEATURED__: JSON.stringify(featured(hotels.files)), __FLIGHTS__: JSON.stringify(flights ? `/data/${flights.version}` : "") } }),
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
      // The iPhone app's own copy of the hotels.
      for (const [fileName, source] of appFiles(hotels)) this.emitFile({ type: "asset", fileName, source });
    },
  };
}

export default defineConfig({
  // Set PINPOINTS_GOOGLE_KEY to try another key, or to an empty text to do without.
  define: { __GOOGLE_KEY__: JSON.stringify(process.env.PINPOINTS_GOOGLE_KEY ?? GOOGLE_KEY) },
  root: import.meta.dirname,
  publicDir: "public",
  plugins: [packedData()],
  server: { port: 5173, fs: { allow: [".."] } },
  preview: { port: 4173 },
  // MapLibre is most of it, loads on its own after the page, and can't be split further.
  worker: { format: "es" },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 1200 },
});
