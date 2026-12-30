// Downloads what the flights build needs besides the flights.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { AirportRow } from "../../shared/flights.ts";
import { CACHE, getText } from "../data/fetch.ts";
import { addDays } from "./archive.ts";
import type { Pair } from "./ends.ts";
import { fields, learnSales, type Sales } from "./sold.ts";

const AIRPORTS = "https://whatflieswhere.com/data/airports.csv";
const CALLSIGNS = "https://vrs-standing-data.adsb.lol/routes.csv.gz";
const HEIGHTS = "https://vrs-standing-data.adsb.lol/airports.csv.gz";
const ON_TIME = "https://transtats.bts.gov/PREZIP/On_Time_Marketing_Carrier_On_Time_Performance_Beginning_January_2018";

async function getBytes(url: string): Promise<Buffer | undefined> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
      if (response.status === 404) return undefined;
      if (!response.ok) throw new Error(`${response.status} from ${url}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
    }
  }
}

const rows = (csv: string): Record<string, string>[] => {
  const [head, ...lines] = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const names = fields(head!);
  return lines.map((line) => Object.fromEntries(fields(line).map((value, i) => [names[i]!, value])));
};

/** "Paris (Orly, Val-de-Marne)" and "Birmingham, West Midlands" to the city alone. */
export const cityOf = (text: string): string => text.split(/[(,/]/)[0]!.trim();

/** How high airports are above the sea, in feet, by four-letter code and by three-letter code. */
async function getHeights(): Promise<Map<string, number>> {
  const body = await getBytes(HEIGHTS);
  if (!body) throw new Error(`Nothing at ${HEIGHTS}`);
  const out = new Map(rows((body[0] === 0x1f ? gunzipSync(body) : body).toString("utf8")).flatMap((r): [string, number][] => (Number.isFinite(parseInt(r["AltitudeFeet"]!)) ? [r["ICAO"], r["IATA"]].filter((code) => !!code).map((code) => [code!, parseInt(r["AltitudeFeet"]!)]) : [])));
  if (out.size < 5000 || !(out.get("SKBO")! > 8000)) throw new Error(`The columns of ${HEIGHTS} have changed`);
  return out;
}

/** Airports with airline flights. `kept` is the last list, for when theirs can't be had. */
export async function getAirports(kept: AirportRow[]): Promise<AirportRow[]> {
  try {
    const list = rows(await getText(AIRPORTS));
    if (list.length < 2500) throw new Error(`Only ${list.length} airports in ${AIRPORTS}`);
    const heights = await getHeights();
    const airports = list.map((r): AirportRow => [r["iata"]!, cityOf(r["city"]!) || r["name"]!, r["name"]!, r["country_code"]!, Math.round(+r["latitude"]! * 1e4) / 1e4, Math.round(+r["longitude"]! * 1e4) / 1e4, Number(r["weekly_departures"]), r["icao"]!, heights.get(r["icao"]!) ?? heights.get(r["iata"]!) ?? 0]);
    if (airports.some((a) => !/^[A-Z]{3}$/.test(a[0]) || a.slice(4, 7).some((n) => !Number.isFinite(n)))) throw new Error(`The columns of ${AIRPORTS} have changed`);
    return airports.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  } catch (error) {
    if (!kept.length) throw error;
    console.log(`::warning::Using the airports from last time. ${error instanceof Error ? error.message : error}`);
    return kept;
  }
}

/** Where each callsign is said to fly. A flight with stops gives a pair for each hop. */
export async function getCallsigns(icao: Map<string, string>): Promise<Map<string, Pair[]>> {
  const body = await getBytes(CALLSIGNS);
  if (!body) throw new Error(`Nothing at ${CALLSIGNS}`);
  const out = new Map<string, Pair[]>();
  for (const r of rows((body[0] === 0x1f ? gunzipSync(body) : body).toString("utf8"))) {
    const stops = (r["AirportCodes"] ?? "").split("-").map((code) => icao.get(code));
    const pairs = stops.slice(1).flatMap((to, i): Pair[] => (stops[i] && to && stops[i] !== to ? [[stops[i], to]] : []));
    if (pairs.length) out.set(r["Callsign"]!, pairs);
  }
  if (out.size < 200_000) throw new Error(`Only ${out.size} callsigns in ${CALLSIGNS}`);
  return out;
}

/** The newest on-time records. They run about two months behind, which is fine for telling who sells a flight. */
export async function getSales(today: string): Promise<Sales> {
  let month = `${today.slice(0, 7)}-01`;
  for (let back = 0; back < 6; back++) {
    month = `${addDays(month, -1).slice(0, 7)}-01`;
    const [year, number] = [month.slice(0, 4), Number(month.slice(5, 7))];
    const path = join(CACHE, "flights", `on-time-${year}-${number}.zip`);
    const zip = existsSync(path) ? readFileSync(path) : await getBytes(`${ON_TIME}_${year}_${number}.zip`);
    // The site answers a missing file with a page.
    if (zip?.toString("latin1", 0, 2) !== "PK") continue;
    mkdirSync(join(CACHE, "flights"), { recursive: true });
    writeFileSync(path, zip);
    const sales = await learnSales(zip);
    console.log(`Regional flights told apart with ${year}-${number}'s records, ${sales.size} flights`);
    return sales;
  }
  throw new Error("No on-time records in the last six months");
}
