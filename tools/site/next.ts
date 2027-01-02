// The new look, which the live site has since the maintainer said so on 2027-01-02: PINPOINTS_NEXT=1 in deploy-worker.yml and
// deploy.yml builds the site with it. Without that nothing of it is in the build, which is the way back to the old one.
//
// A file X.next.ts beside X.ts takes its place, and what X.next.css says comes after X.css. Once nobody needs the old look each
// takes its neighbour's place for good, and this file goes.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import type { Plugin } from "vite";
import * as next from "../../shared/look.next.ts";
import type { AirportSpots, NearFile, RoutesFile } from "../../shared/packed.ts";
import { spotWords } from "../../web/src/explore/page.ts";
import { EXAMPLES } from "../../web/src/explore/view.ts";
import { Net } from "../../web/src/flights/net.ts";

export const NEXT = process.env.PINPOINTS_NEXT === "1";
/** Saved on the website, which has a switch of its own. The privacy policy covers it. */
export const SAVED = NEXT && process.env.PINPOINTS_SAVED === "1";
/** "Track prices in Vacation Price Tracker" on a flight. Off until the maintainer says so, and both apps work with it. */
export const TRACK = NEXT && process.env.PINPOINTS_TRACK === "1";

/** Files that take the place of those with their names in web/public/, such as the icon. Beside them they would be published. */
const FILES = join(import.meta.dirname, "../../web/next");

const beside = (file: string) => file.replace(/(\.\w+)$/, ".next$1");
const block = (colors: Record<string, string>) => Object.entries(colors).map(([name, value]) => `  --${name}: ${value};`).join("\n");

/** The places to start from and what they are called, so that Explore's first screen doesn't wait for the flights. */
export function origins(flights: Map<string, string>): [code: string, name: string][] {
  const read = <T>(name: string) => JSON.parse(flights.get(`${name}.json`)!) as T;
  const net = new Net(read<RoutesFile>("routes"), read<AirportSpots>("airports"), read<NearFile>("near"));
  return EXAMPLES.flatMap((code) => net.spot(code) ?? []).map((spot) => [spot.code, spotWords(spot)]);
}

/** The colors as style.css names them. A page without a script follows the device, and says so with a media query. */
export function colorRules(script: boolean): string {
  const dark = block(next.DARK);
  return `:root {\n${block({ ...next.LIGHT, ...next.BRAND, ...next.OVER_NIGHT })}\n}\n`
    + (script ? `:root[data-theme="dark"] {\n${dark}\n}\n` : `@media (prefers-color-scheme: dark) { :root {\n${dark}\n} }\n`)
    // The start screen's search is on white in dark mode too, until a phone gives it the whole screen.
    + `.wide .find.big .drop, .wide .find.big .box, .phone .find.big:not(.open) .box {\n${block(next.LIGHT)}\n}\n`;
}

/** What goes at the end of a style sheet, or nothing. page.css brings style.css along by itself, out of a plugin's reach. */
export function nextStyles(file: string): string {
  const name = relative(join(import.meta.dirname, "../../web/src"), file);
  const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
  if (name === "style.css") return colorRules(true) + read(beside(file));
  if (name === "page.css") return colorRules(false) + read(join(dirname(file), "style.next.css")) + read(beside(file));
  return read(beside(file));
}

export function nextLook(): Plugin {
  return {
    name: "next-look",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || !/\.tsx?$/.test(source)) return null;
      const found = await this.resolve(source, importer, { ...options, skipSelf: true });
      const other = found && beside(found.id);
      // The new file may build on the one it replaces.
      return other && other !== importer && existsSync(other) ? other : null;
    },
    transform(code, id) {
      const file = id.split("?")[0]!;
      if (!file.endsWith(".css") || file.includes("node_modules")) return null;
      for (const path of [beside(file), ...(file.endsWith("page.css") ? [join(dirname(file), "style.next.css")] : [])]) if (existsSync(path)) this.addWatchFile(path);
      const more = nextStyles(file);
      return more ? { code: `${code}\n${more}`, map: null } : null;
    },
    // After Vite has copied web/public/, so these are what stays.
    generateBundle() {
      for (const fileName of readdirSync(FILES)) this.emitFile({ type: "asset", fileName, source: readFileSync(join(FILES, fileName)) });
    },
    configureServer(server) {
      for (const name of readdirSync(FILES)) server.middlewares.use(`/${name}`, (_, response) => {
        response.setHeader("content-type", name.endsWith(".svg") ? "image/svg+xml" : "image/png");
        response.end(readFileSync(join(FILES, name)));
      });
    },
    transformIndexHtml: { order: "pre", handler: (html, { path }) => html.replaceAll("#0b3f45", /index|account/.test(path) ? next.NIGHT.ground : next.BRAND.teal).replaceAll("#fff6e9", next.BRAND.cream) },
  };
}
