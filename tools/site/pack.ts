// Turns data/ into the files the site downloads: an index of places, and the hotels split by
// country so that looking at Tuscany doesn't download the world.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chainOf, type Hotel, type Region } from "../../shared/data.ts";
import { lights } from "./lights.ts";
import { FEATURED, onStill, type FeaturedPlace } from "../../shared/featured.ts";
import { boundsOf } from "../../shared/geo.ts";
import { KINDS, type HotelRow, type PlacesFile, type ShardFile } from "../../shared/packed.ts";
import { fold } from "../../shared/text.ts";

/** Countries with more hotels than this are split by state. */
const SPLIT = 1500;

const isLatin = (text: string) => !/(?![\p{Script=Latin}\p{Script=Common}])\p{L}/u.test(text);

export function pack(hotels: Hotel[], regions: Region[], hotelRegions: Map<string, string[]>, built: string): Map<string, string> {
  const index = new Map(regions.map((r, i) => [r.id, i]));
  const of = (h: Hotel) => (hotelRegions.get(h.id) ?? []).map((id) => regions[index.get(id)!]!);
  const perCountry = new Map<string, number>();
  for (const h of hotels) perCountry.set(h.country, (perCountry.get(h.country) ?? 0) + 1);

  const count = new Array<number>(regions.length).fill(0);
  const shards = new Map<string, Hotel[]>();
  const shardsOf = regions.map(() => new Set<string>());
  for (const h of hotels) {
    const state = perCountry.get(h.country)! > SPLIT ? `-${of(h).filter((r) => r.kind === "region").map((r) => r.id)[0] ?? "other"}` : "";
    const shard = `${h.country.toLowerCase()}${state}`;
    const list = shards.get(shard);
    if (list) list.push(h);
    else shards.set(shard, [h]);
    for (const r of of(h)) {
      const i = index.get(r.id)!;
      count[i]!++;
      shardsOf[i]!.add(shard);
    }
  }

  const names = [...shards.keys()].sort();
  const places: PlacesFile = {
    built,
    shards: names,
    boxes: names.map((name) => boundsOf(shards.get(name)!)!),
    places: regions.map((r, i) => [r.id, r.name, r.where, KINDS.indexOf(r.kind), r.alias.filter((a) => fold(a) !== fold(r.name)), r.pop, count[i]!, [...shardsOf[i]!].map((s) => names.indexOf(s)).sort((a, b) => a - b)]),
  };
  const out = new Map([["places.json", JSON.stringify(places)]]);
  for (const [name, list] of shards) {
    const brands = [...new Set(list.map((h) => h.brand))].sort();
    const rows = list.map((h): HotelRow => [h.id, brands.indexOf(h.brand), h.name, h.street, area(h, of(h)), h.lat, h.lon, h.web, h.seen, h.approx ? 1 : 0, of(h).map((r) => index.get(r.id)!)]);
    out.set(`${name}.json`, JSON.stringify({ brands, hotels: rows } satisfies ShardFile));
  }
  return out;
}

/** "Florence, Tuscany, Italy". The source's city can be in another script or missing, so prefer the place's name. */
function area(h: Hotel, places: Region[]): string {
  const cities = places.filter((r) => r.kind === "city").sort((a, b) => b.pop - a.pop);
  const city = cities.find((r) => [r.name, ...r.alias].some((n) => fold(n) === fold(h.city))) ?? cities[0];
  if (city) return [city.name, city.where].filter(Boolean).join(", ");
  const above = places.find((r) => r.kind === "region") ?? places.find((r) => r.kind === "country");
  const own = h.city && isLatin(h.city) ? h.city : "";
  return [...new Set([own, above?.name ?? "", above?.where ?? ""])].filter(Boolean).join(", ");
}

/** The packed files from the committed data, and a folder name that changes when they do. */
export function packCommitted(folder = join(import.meta.dirname, "../../data")): { version: string; files: Map<string, string>; lights: string } {
  const read = <T>(name: string) => JSON.parse(readFileSync(join(folder, name), "utf8")) as T;
  const { hotels } = read<{ hotels: Hotel[] }>("hotels.json");
  const files = pack(
    hotels,
    read<{ regions: Region[] }>("regions.json").regions,
    new Map(read<{ hotels: [string, ...string[]][] }>("hotel-regions.json").hotels.map(([id, ...ids]) => [id, ids])),
    read<{ built: string }>("meta.json").built,
  );
  const hash = createHash("sha256");
  for (const [name, body] of files) hash.update(name).update(body);
  return { version: hash.digest("hex").slice(0, 10), files, lights: JSON.stringify(lights(hotels)) };
}

/** What the start screen shows. A place that is no longer in the data is left out. */
export function featured(packed: Map<string, string>): FeaturedPlace[] {
  const { places, shards } = JSON.parse(packed.get("places.json")!) as PlacesFile;
  return FEATURED.flatMap((view) => {
    const index = places.findIndex((p) => p[0] === view.id);
    const place = places[index];
    if (!place) return [];
    const hotels = place[7].flatMap((s) => (JSON.parse(packed.get(`${shards[s]}.json`)!) as ShardFile).hotels).filter((h) => h[10].includes(index));
    const dots = new Map(hotels.flatMap((h) => { const at = onStill(view, h[5], h[6]); return at ? [[at.join(), [...at, chainOf(h[0])] as FeaturedPlace["dots"][number]] as const] : []; }));
    return [{ id: view.id, name: place[1], count: place[6], dots: [...dots.values()] }];
  });
}
