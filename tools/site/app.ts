// The data as the iPhone app gets it: a copy inside the app, and a newer one from the site.
// `npm run data` in mobile/ runs this to write the copies that ship inside.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LinesFile, PlacesFile, RoutesFile } from "../../shared/packed.ts";
import { FORMAT, writePack, type AppIndex, type Kind } from "../../shared/pack.ts";
import { climateFile } from "./climate.ts";
import { packCommittedFlights } from "./flights.ts";
import { packCommitted } from "./pack.ts";
import { NOT_IN_APP, packCommittedTrains } from "./trains.ts";

interface Packed {
  version: string;
  files: Map<string, string>;
}
/** Null for one that couldn't be built. */
export type AppSets = Record<Kind, Packed | null>;

/** The day each kind of data is from, YYYY-MM-DD. */
const BUILT: Record<Kind, (read: <T>(name: string) => T, names: string[]) => string> = {
  hotels: (read) => read<PlacesFile>("places.json").built,
  flights: (read) => read<RoutesFile>("routes.json").week[1],
  // The last time any of the timetables was read.
  trains: (read, names) => names.filter((name) => name !== "towns.json" && name !== "credits.json").map((name) => read<LinesFile>(name).read).sort().at(-1)!,
};

const packOf = (kind: Kind, { version, files }: Packed) => {
  const built = BUILT[kind]((name) => JSON.parse(files.get(name)!), [...files.keys()]);
  return { built, body: writePack(version, built, files) };
};

/** What the site serves for the app, by path. */
export function appFiles(sets: AppSets): Map<string, string | Uint8Array<ArrayBuffer>> {
  const index: AppIndex = { format: FORMAT };
  const out = new Map<string, string | Uint8Array<ArrayBuffer>>();
  for (const [kind, packed] of Object.entries(sets) as [Kind, Packed | null][]) {
    if (!packed) continue;
    const { built, body } = packOf(kind, packed);
    // Text, so that GitHub Pages compresses it: 10 MB of hotels go over the network as about 2.
    const path = `data/${packed.version}/app.txt`;
    index[kind] = { version: packed.version, built, path: `/${path}`, md5: createHash("md5").update(body).digest("hex") };
    out.set(path, body);
  }
  return out.set("data/app.json", JSON.stringify(index));
}

/** The trains without the sources that can't be in the app, so that a train put together from one of those is left as its other half. */
export function trainsForApp(folder?: string, today?: string): Packed | null {
  const packed = packCommittedTrains(folder, today, NOT_IN_APP);
  return packed && { version: packed.version, files: new Map([...packed.files, ["credits.json", JSON.stringify(packed.credits)]]) };
}

/** With the typical weather, which only the app has in the same file. Without it Explore offers no month. */
export function flightsForApp(packed: Packed | null, folder?: string): Packed | null {
  const climate = packed && climateFile(folder);
  return climate ? { version: `${packed.version}-${climate.version}`, files: new Map([...packed.files, ["climate.json", climate.body]]) } : packed;
}

export const committed = (folder = process.env.PINPOINTS_DATA): AppSets => ({ hotels: packCommitted(folder), flights: flightsForApp(packCommittedFlights(folder), folder), trains: trainsForApp(folder, process.env.PINPOINTS_TODAY) });

if (import.meta.main) {
  const folder = join(import.meta.dirname, "../../mobile/assets/data");
  mkdirSync(folder, { recursive: true });
  for (const [kind, packed] of Object.entries(committed()) as [Kind, Packed | null][]) {
    // The site can do without one for a week, but an app that ships without it can't.
    if (!packed) throw new Error(`No ${kind} to put in the app`);
    writeFileSync(join(folder, `${kind}.pack`), packOf(kind, packed).body);
    console.log(`Wrote mobile/assets/data/${kind}.pack`);
  }
}
