// Builds data/hotels.json and the region index. Run weekly by .github/workflows/data.yml, or by
// hand with `npm run data`. Fails, and writes nothing, if any chain loses more than 10% of its hotels.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CHAINS, type ChainId } from "../../shared/chains.ts";
import type { Hotel } from "../../shared/data.ts";
import { NOT_A_HOTEL, readRuns, type Sighting } from "./atp.ts";
import { fillPositions, missingMarriotts, strays, suspects } from "./fill.ts";
import { locate } from "./geo.ts";
import { countByChain, daysBetween, dedupe, drops, mergeRuns, metres } from "./merge.ts";
import { chainPlaces, latestRelease, loadPlaces, open } from "./overture.ts";
import { buildRegions, type TravelRegion } from "./regions.ts";

const DATA = join(import.meta.dirname, "../../data");
/** Hilton's scrape is so patchy that a first build has to look back a year. */
const FIRST_RUN = "2025-12-01";
const WINDOW_DAYS = 75;
/** Hilton's runs are partial and months apart, so telling that one has closed takes a year of them. */
const HILTON_DAYS = 365;
/** An Overture hotel is kept this long after the last release that listed it. */
const OVERTURE_DAYS = 100;

const read = <T>(name: string): T => JSON.parse(readFileSync(join(DATA, name), "utf8")) as T;

interface Curated {
  brand: string;
  checked: string;
  hotels: (Omit<Hotel, "chain" | "brand" | "seen" | "src">)[];
}
interface Extra {
  checked: string;
  exclude: string[];
  fixes: Record<string, Partial<Hotel>>;
  hotels: Omit<Hotel, "seen" | "src">[];
}

const today = new Date().toISOString().slice(0, 10);
const step = (text: string) => console.log(`\n== ${text}`);
const started = Date.now();

const previous: Hotel[] = existsSync(join(DATA, "hotels.json")) ? read<{ hotels: Hotel[] }>("hotels.json").hotels.filter((h) => !NOT_A_HOTEL.test(h.name)) : [];
const regionIds = existsSync(join(DATA, "region-ids.json")) ? read<Record<string, string[]>>("region-ids.json") : {};
const daysAgo = (days: number) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
const recent = previous.length ? daysAgo(WINDOW_DAYS) : FIRST_RUN;
const since = { marriott: recent, hilton: [FIRST_RUN, daysAgo(HILTON_DAYS)].sort().at(-1)!, hyatt: recent, ihg: recent, accor: recent, wyndham: recent };

step(`All The Places runs since ${recent}, and Hilton's since ${since.hilton}`);
const runs = await readRuns(since);
const scraped: Sighting[] = Object.entries(runs).flatMap(([chain, list]) => mergeRuns(previous.filter((h) => h.chain === chain && h.src === "atp"), list, today, chain === "hilton"));
const still = new Set(scraped.map((h) => h.id));
const gone = previous.filter((h) => h.src === "atp" && !still.has(h.id));
if (gone.length) console.log(`Missing from the last runs that should have had them, dropped:\n  ${gone.map((h) => `${h.id} ${h.name}, last seen ${h.seen}`).join("\n  ")}`);

const release = await latestRelease();
step(`Overture ${release}`);
const db = await open(release);
await loadPlaces(db, release);
const places = await chainPlaces(db);

const extra = read<Extra>("extra.json");
const placed = fillPositions(scraped.map((h) => ({ ...h, ...extra.fixes[h.id] })), places);
const placeless = scraped.filter((h) => !placed.some((p) => p.id === h.id));
if (placeless.length) console.log(`No position, left out: ${placeless.map((h) => `${h.id} ${h.name}`).join("; ")}`);
const codes = new Set(placed.map((h) => h.id));
const filled = missingMarriotts(places, scraped, release.slice(0, 10));
const fresh = new Set(filled.map((h) => h.id));
filled.push(...previous.filter((h) => h.src === "overture" && !fresh.has(h.id) && !codes.has(h.id) && daysBetween(h.seen, today) <= OVERTURE_DAYS));

const hand: Hotel[] = [];
for (const [chain, file] of [["fourseasons", "four-seasons.json"], ["rosewood", "rosewood.json"], ["auberge", "auberge.json"], ["onehotels", "one-hotels.json"]] as const) {
  const list = read<Curated>(file);
  hand.push(...list.hotels.map((h) => ({ ...h, id: `${chain}:${h.id}`, chain, brand: list.brand, seen: list.checked, src: "hand" as const })));
}
const coded = [...placed, ...filled];
for (const h of extra.hotels)
  if (!coded.some((o) => o.chain === h.chain && o.brand === h.brand && metres(o, h) < 300)) hand.push({ ...h, id: `${h.chain}:x-${h.id}`, seen: extra.checked, src: "hand" });

const skip = new Set(extra.exclude);
const candidates = dedupe([...coded, ...hand].filter((h) => !skip.has(h.id)).map((h) => ({ ...h, ...extra.fixes[h.id] })));

const doubts = suspects(candidates.filter((h) => h.src === "overture"), candidates.filter((h) => h.src !== "overture"));
if (doubts.length) console.log(`Worth checking, and correcting in data/extra.json:\n  ${doubts.join("\n  ")}`);

const { hits, divisions, countries, towns } = await locate(db, release, candidates);
const far = strays(candidates, towns, previous);
if (far.length) console.log(`New or moved, and far from the city in the address. Worth checking, and correcting in data/extra.json:\n  ${far.join("\n  ")}`);
const settled = candidates.map((h) => ({ ...h, country: extra.fixes[h.id]?.country ?? countries.get(h.id) ?? h.country }));
const moved = settled.filter((h, i) => candidates[i]!.country && h.country !== candidates[i]!.country);
if (moved.length) console.log(`Country from the map, not the address:\n  ${moved.map((h) => `${h.id} ${h.name}: ${h.country}`).join("\n  ")}`);
// One bad record shouldn't cost the week's refresh. With a real country, every hotel is in a region.
const real = new Set(divisions.map((d) => d.country));
const hotels = settled.filter((h) => real.has(h.country));
if (hotels.length < settled.length) console.log(`::warning::No known country, left out: ${settled.filter((h) => !real.has(h.country)).map((h) => `${h.id} (${h.country || "none"})`).join(", ")}`);

step("Counts");
const before = countByChain(previous);
const after = countByChain(hotels);
for (const { id, name } of CHAINS) console.log(`${name.padEnd(16)} ${String(before[id] ?? 0).padStart(6)} -> ${String(after[id] ?? 0).padStart(6)}`);
const lost = drops(before, after);
if (lost.length) {
  console.log(`::error::A chain lost more than 10% of its hotels (${lost.join("; ")}). Nothing was written, so the last good data stays.`);
  if (!process.argv.includes("--accept-drop")) process.exit(1);
}
const empty = CHAINS.filter(({ id }) => !after[id as ChainId]);
if (empty.length) throw new Error(`No hotels for ${empty.map((c) => c.name).join(", ")}`);

step("Regions");
const travel = read<{ regions: TravelRegion[] }>("travel-regions.json").regions;
const { regions, hotelRegions, ids } = buildRegions(hotels, hits, divisions, travel, regionIds);
const nowhere = hotels.filter((h) => !hotelRegions.get(h.id)?.length);
console.log(`${regions.length} regions.`);
if (nowhere.length) throw new Error(`In no region at all: ${nowhere.map((h) => h.id).join(", ")}`);
const missing = travel.filter((t) => !regions.some((r) => r.name === t.name));
if (missing.length) console.log(`Travel regions with no hotels: ${missing.map((t) => t.name).join(", ")}`);

// One record a line, so that a weekly change reads as a short diff.
const lines = (head: object, key: string, items: string[]) => `${JSON.stringify(head).slice(0, -1)},"${key}":[\n${items.join(",\n")}\n]}\n`;
writeFileSync(join(DATA, "hotels.json"), lines({ license: "CC0-1.0 AND CDLA-Permissive-2.0, see NOTICE.md" }, "hotels", hotels.map((h) => JSON.stringify(h))));
writeFileSync(join(DATA, "regions.json"), lines({ license: "ODbL-1.0, see NOTICE.md" }, "regions", regions.map((r) => JSON.stringify(r))));
writeFileSync(join(DATA, "hotel-regions.json"), lines({ license: "ODbL-1.0, see NOTICE.md" }, "hotels", hotels.map((h) => JSON.stringify([h.id, ...hotelRegions.get(h.id)!]))));
writeFileSync(join(DATA, "region-ids.json"), `{\n${Object.entries(ids).map(([key, list]) => `${JSON.stringify(key)}:${JSON.stringify(list)}`).join(",\n")}\n}\n`);
writeFileSync(join(DATA, "meta.json"), `${JSON.stringify({ built: today, overture: release, counts: after }, null, 2)}\n`);
console.log(`\nDone in ${Math.round((Date.now() - started) / 1000)} s.`);
process.exit(0);
