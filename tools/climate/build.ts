// Builds data/climate.json from Meteostat. Run by hand with `npm run climate`: the years are over, so it only
// changes when airports are added or Meteostat corrects something. About 700 MB of downloads the first time, and what
// was worked out of them is kept in .cache/climate/. Delete that to ask Meteostat again.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { CLIMATE_FORMAT, type ClimateFile, type ClimateRow, type Months } from "../../shared/climate.ts";
import type { AirportsFile } from "../../shared/flights.ts";
import { CACHE } from "../data/fetch.ts";
import { choose, gap, heightOf, type Spot } from "./near.ts";
import { fromDays, fromNormals, station, YEARS, type Station } from "./normals.ts";

const DATA = join(import.meta.dirname, "../../data");
const FROM = "https://bulk.meteostat.net/v2";
const AT_ONCE = 12;

/** Null when there is no such file. */
async function get(path: string, tries = 4): Promise<string | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${FROM}/${path}`, { signal: AbortSignal.timeout(120_000) });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`${response.status} from ${path}`);
      return gunzipSync(Buffer.from(await response.arrayBuffer())).toString();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
    }
  }
}

interface Listed {
  id: string;
  location: { latitude: number; longitude: number; elevation: number | null };
  inventory: { daily?: { start: string | null }; normals?: { end: number | null } };
}
const listed = (JSON.parse((await get("stations/lite.json.gz"))!) as Listed[]).flatMap(({ id, location: at, inventory }) => {
  const [normals, days] = [inventory.normals?.end === YEARS[1], (inventory.daily?.start ?? "9") < "2011-02"];
  return at.elevation !== null && (normals || days) ? [{ id, normals, days, lat: at.latitude, lon: at.longitude, height: at.elevation }] : [];
});

// One whose height isn't known is left out.
const list = listed.filter((s) => s.height || !heightOf(s, listed));

const { airports } = JSON.parse(readFileSync(join(DATA, "airports.json"), "utf8")) as AirportsFile;
const guessed: string[] = [];
const near = airports.map(([code, , , , lat, lon, , , feet]) => {
  const place: Spot = { lat, lon, height: feet * 0.3048 };
  place.height = heightOf(place, list);
  if (!feet && place.height) guessed.push(code);
  return { code, stations: list.flatMap((s) => { const g = gap(place, s); return g === null ? [] : [{ gap: g, id: s.id }]; }) };
});

const wanted = new Set(near.flatMap((a) => a.stations.map((s) => s.id)));
const queue = list.filter((s) => wanted.has(s.id));
const found = new Map<string, Station>();
// Worked out again when the sums change.
const folder = join(CACHE, "climate", createHash("sha256").update(readFileSync(join(import.meta.dirname, "normals.ts"))).digest("hex").slice(0, 10));
mkdirSync(folder, { recursive: true });
console.log(`${queue.length} weather stations near ${airports.length} airports. Left out ${listed.length - list.length} of unknown height, and took the height of ${guessed.length} airports from the stations around: ${guessed.join(" ")}`);
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let s = queue.pop(); s; s = queue.pop()) {
    const kept = join(folder, `${s.id}.json`);
    if (!existsSync(kept)) {
      const [normals, days] = await Promise.all([s.normals ? get(`normals/${s.id}.csv.gz`) : null, s.days ? get(`daily/${s.id}.csv.gz`) : null]);
      writeFileSync(kept, JSON.stringify(station(fromNormals(normals ?? ""), fromDays(days ?? ""))));
    }
    found.set(s.id, JSON.parse(readFileSync(kept, "utf8")) as Station);
  }
}));

const round = (months: Months | null, times = 1): Months | null => months?.map((n) => Math.round(n * times) + 0) ?? null;
const rows = near.flatMap(({ code, stations }): ClimateRow[] => {
  const { high, rain, rainy } = choose(stations.map((s) => ({ gap: s.gap, station: found.get(s.id)! })));
  return high || rain ? [[code, round(high, 10), round(rain), round(rainy)]] : [];
}).sort((a, b) => (a[0] < b[0] ? -1 : 1));

const head: Omit<ClimateFile, "airports"> = {
  format: CLIMATE_FORMAT,
  license: "CC BY 4.0, https://creativecommons.org/licenses/by/4.0/",
  source: "Meteostat and its data providers, https://meteostat.net. Averages of the nearest weather stations, some worked out from daily figures, rounded.",
  years: YEARS,
  built: new Date().toISOString().slice(0, 10),
};
writeFileSync(join(DATA, "climate.json"), `${JSON.stringify(head).slice(0, -1)},"airports":[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]}\n`);
console.log(`${rows.length} of ${airports.length} airports: ${["highs", "rain", "rainy days"].map((what, i) => `${rows.filter((r) => r[i + 1]).length} with ${what}`).join(", ")}`);
