// All The Places: weekly scrapes of the chains' own hotel finders. https://alltheplaces.xyz (CC0)
import type { Hotel } from "../../shared/data.ts";
import { brandName, type Scraped } from "./brands.ts";
import { cleanName, titleCase } from "./names.ts";
import { cached, getText } from "./fetch.ts";

export const SPIDERS: Record<Scraped, string> = {
  marriott: "marriott_hotels",
  hilton: "hilton",
  hyatt: "hyatt",
  ihg: "ihg_hotels",
  accor: "accor",
  wyndham: "wyndham",
};

const HISTORY = "https://data.alltheplaces.xyz/runs/history.json";
const RUNS = "https://alltheplaces-data.openaddresses.io/runs";

export interface Feature {
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: [number, number] } | null;
}

/** One hotel from one run. `lat`/`lon` can be missing; the build fills those from Overture. */
export type Sighting = Omit<Hotel, "lat" | "lon"> & { lat: number | null; lon: number | null };

export interface Run {
  /** YYYY-MM-DD */
  date: string;
  hotels: Sighting[];
}

/**
 * Reads a run's file line by line. Some published files stop part way through, which would break
 * a plain JSON.parse and lose the hotels that did arrive.
 */
export function parseFeatures(text: string): Feature[] {
  const out: Feature[] = [];
  for (const line of text.split("\n")) {
    const row = line.trim().replace(/,$/, "");
    if (!/^\{\s*"type":\s*"Feature"\s*,/.test(row)) continue;
    try {
      const parsed = JSON.parse(row) as Feature;
      if (parsed.properties && typeof parsed.properties === "object") out.push(parsed);
    } catch {
      // The cut-off last line of a truncated file.
    }
  }
  return out;
}

// Test records, hotels that have not opened, cruise ships, and hotels IHG lists while they leave
// the group ("Independent (SPHC)"), which are not part of any IHG brand.
export const NOT_A_HOTEL = /\btest hotel\b|don'?t reserve|hotel de test|\btest for\b|\(\s*(?:re-?)?opening\b|\bopening (?:soon|(?:in )?(?:early|mid|late|spring|summer|fall|winter|quarter|q[1-4]|january|february|march|april|may|june|july|august|september|october|november|december|20\d\d)\b)|\((?:january|february|march|april|may|june|july|august|september|october|november|december) 20\d\d\)|^explora [ivx]+$|^independent \(sphc\)/i;

const raw = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
/**
 * The scraper sometimes saves IHG's page template before it is filled in: "${hotelInfo.address.city}".
 * Wyndham has a few hotels with somebody's email address typed in as the street or the city.
 */
const text = (value: unknown) => (/\$\{|\S@\S+\.\w/.test(raw(value)) ? "" : raw(value));

export function codeOf(chain: Scraped, ref: string): string | null {
  const code = chain === "ihg" ? ref.match(/\/([a-z0-9]{5})\/hoteldetail/i)?.[1] : ref;
  return code && /^[a-z0-9_-]{3,12}$/i.test(code) ? code.toLowerCase() : null;
}

/** Accor gives one line: "76 Avenue d'Aix les Bains, 74600 SEYNOD". The city follows the postcode. */
function cityFrom(address: string): string {
  const city = address.match(/(?:^|[\s,])[\d-]{4,9}\s+([^\d,]{2,40})$/)?.[1]?.replace(/\s+cedex\b.*$/i, "").trim() ?? "";
  return city && city === city.toUpperCase() ? titleCase(city) : city;
}

/** Some runs have each hotel's page in its own country's language. These two chains have the same page in English. */
export const inEnglish = (web: string) =>
  web.replace(/^(https:\/\/www\.hilton\.com\/)[a-z]{2}(?:-[a-z0-9]+)*(?=\/hotels\/)/i, "$1en").replace(/^(https:\/\/www\.marriott\.com\/)[a-z]{2}(?:-[a-z0-9]+)*\/(?=[a-z0-9]{5}\/?$)/i, "$1");

export function normalise(chain: Scraped, feature: Feature, date: string): Sighting | null {
  const p = feature.properties;
  const code = codeOf(chain, text(p.ref));
  const web = inEnglish(text(p.website));
  let name = cleanName(raw(p.name));
  if (!code || !name || NOT_A_HOTEL.test(name) || !web.startsWith("https://")) return null;
  if (name.includes("${")) {
    const [, brand, place] = web.match(/ihg\.com\/([^/]+)\/hotels\/[^/]+\/[^/]+\/([^/]+)\//) ?? [];
    if (!brand || !place) return null;
    name = titleCase(`${brand} ${place}`.replace(/-/g, " "));
  }
  const at = feature.geometry?.coordinates;
  const good = at && Math.abs(at[1]) <= 90 && Math.abs(at[0]) <= 180 && (at[0] !== 0 || at[1] !== 0);
  return {
    id: `${chain}:${code}`,
    chain,
    brand: brandName(chain, text(p.brand) || undefined, name, web),
    name,
    street: text(p["addr:street_address"]) || text(p["addr:full"]),
    city: text(p["addr:city"]) || cityFrom(text(p["addr:full"])),
    region: text(p["addr:state"]),
    country: text(p["addr:country"]).toUpperCase().slice(0, 2),
    lat: good ? round(at[1]) : null,
    lon: good ? round(at[0]) : null,
    web,
    seen: date,
    src: "atp",
  };
}

/** Five decimals is about a metre. */
export const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** Run ids since `since` (YYYY-MM-DD), oldest first. */
export async function runsSince(since: string): Promise<string[]> {
  const history = JSON.parse(await getText(HISTORY)) as { run_id: string }[];
  return history.map((run) => run.run_id).filter((id) => /^\d{4}(-\d\d){5}$/.test(id) && id.slice(0, 10) >= since).sort();
}

/** Every non-empty run for each chain, from that chain's own first day. */
export async function readRuns(since: Record<Scraped, string>): Promise<Record<Scraped, Run[]>> {
  const runs: Record<Scraped, Run[]> = { marriott: [], hilton: [], hyatt: [], ihg: [], accor: [], wyndham: [] };
  for (const id of await runsSince(Object.values(since).sort()[0]!)) {
    const stats = await getText(`${RUNS}/${id}/stats/_results.json`).catch(() => null);
    if (!stats) {
      console.log(`  ${id}: no statistics, skipped`);
      continue;
    }
    const counts = new Map((JSON.parse(stats) as { results: { spider: string; features: number }[] }).results.map((r) => [r.spider, r.features]));
    for (const [chain, spider] of Object.entries(SPIDERS) as [Scraped, string][]) {
      if (!counts.get(spider) || id.slice(0, 10) < since[chain]) continue;
      const body = await cached(`atp/${id}__${spider}.geojson`, `${RUNS}/${id}/output/${spider}.geojson`).catch((error: Error) => {
        console.log(`  ${id} ${spider}: ${error.message}, skipped`);
        return "";
      });
      const date = id.slice(0, 10);
      const hotels = parseFeatures(body).flatMap((f) => normalise(chain, f, date) ?? []);
      if (hotels.length) runs[chain].push({ date, hotels });
    }
    console.log(`  ${id}: ${Object.entries(SPIDERS).map(([chain, spider]) => `${chain} ${counts.get(spider) ?? 0}`).join(", ")}`);
  }
  return runs;
}
