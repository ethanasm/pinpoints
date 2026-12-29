// The naming half of the region index: from divisions to places people search for. Pure functions.
import type { Hotel, Region, RegionKind } from "../../shared/data.ts";
import { fold } from "../../shared/text.ts";
import type { Division, Hit } from "./geo.ts";
import { byId, metres } from "./merge.ts";

export interface TravelRegion {
  name: string;
  where: string;
  aliases: string[];
  /** [latitude, longitude] corners. */
  ring: [number, number][];
}

const KIND: Record<string, RegionKind> = { country: "country", dependency: "country", region: "region", county: "county", localadmin: "city", locality: "city", borough: "area", macrohood: "area", neighborhood: "area" };

/** The same for cities whose state or province shares their name. */
const SPOKEN_CITY: Record<string, string[]> = { "US/New York": ["NYC", "New York City"], "CA/Quebec": ["Quebec City", "Ville de Québec"] };

/** Names nobody says out loud, by official name. The official one stays searchable. */
const SPOKEN: Record<string, { name: string; alias?: string[] }> = {
  "US/Maui County": { name: "Maui" },
  "US/Honolulu County": { name: "Oahu", alias: ["Oʻahu"] },
  "US/Kauai County": { name: "Kauai", alias: ["Kauaʻi"] },
  "US/Hawaii County": { name: "Hawaii Island", alias: ["Big Island", "Big Island of Hawaii"] },
  "GR/Thira": { name: "Thira", alias: ["Santorini"] },
  "IT/Roma Capitale": { name: "Rome", alias: ["Roma"] },
  "IT/Venezia": { name: "Venice" },
  "HK/Hong Kong SAR": { name: "Hong Kong" },
  "MO/Macao SAR": { name: "Macau", alias: ["Macao"] },
  "TR/Turkey": { name: "Turkey", alias: ["Türkiye"] },
  "US/United States": { name: "United States", alias: ["USA", "US", "America"] },
  "GB/United Kingdom": { name: "United Kingdom", alias: ["UK", "Great Britain"] },
  "AE/United Arab Emirates": { name: "United Arab Emirates", alias: ["UAE", "Emirates"] },
  "GR/Ioanian Islands": { name: "Ionian Islands" },
  "GR/South Aegean": { name: "South Aegean", alias: ["Greek Islands"] },
  "CZ/Czechia": { name: "Czechia", alias: ["Czech Republic"] },
  "NL/Netherlands": { name: "Netherlands", alias: ["Holland"] },
  "MM/Myanmar": { name: "Myanmar", alias: ["Burma"] },
};

const spokenFor = new Map(Object.entries(SPOKEN).map(([key, value]) => [`${key.slice(0, 2)}/${fold(key.slice(3))}`, value]));

const SUFFIX = / (?:Emirate|Prefecture|Governorate|Province|Region|Municipality|Municipal Unit|Special Administrative Region|Autonomous Region|Metropolitan City|Metropolitan Municipality)$/;
const PREFIX = /^(?:City of|London Borough of|Royal Borough of|Province of|Municipality of|Metropolitan City of|Governorate of|Region of|Community of|Emirate of|Principality of) (?=\p{Lu})/u;

// Common covers the ʻokina in Kauaʻi, which is a letter of no script.
const latin = (text: string) => /\p{Script=Latin}/u.test(text) && !/(?![\p{Script=Latin}\p{Script=Common}])\p{L}/u.test(text);

export function displayName(d: Division): { name: string; alias: string[] } | null {
  let name = [d.en, d.name].find((n) => n && latin(n));
  if (!name) return null;
  const official = name;
  // "Alba / Scotland", "Bolzano - Bozen": the source joins languages. English is last or alone.
  if (name.includes(" / ")) name = name.split(" / ")[d.country === "GB" && name.startsWith("Northern") ? 0 : 1]!;
  if (d.subtype !== "locality" || d.country !== "US") name = name.replace(PREFIX, "").replace(SUFFIX, "");
  // Chinese and Korean cities: "Hangzhou City". Mexico City and Kansas City stay whole.
  if (["CN", "KR", "TW", "JP", "VN"].includes(d.country)) name = name.replace(/ City$/, "");
  const spoken = spokenFor.get(`${d.country}/${fold(official)}`) ?? spokenFor.get(`${d.country}/${fold(name)}`);
  const alias = new Set([official, d.name, d.en ?? "", ...(spoken?.alias ?? []), ...(KIND[d.subtype] === "city" ? (SPOKEN_CITY[`${d.country}/${fold(name) === "quebec" ? "Quebec" : name}`] ?? []) : [])]);
  name = spoken?.name ?? name;
  alias.delete(name);
  alias.delete("");
  return { name, alias: [...alias] };
}

export const slug = (text: string) => fold(text).replace(/ /g, "-");

export function inRing(lat: number, lon: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ay, ax], [by, bx]] = [ring[i]!, ring[j]!];
    if (ay > lat !== by > lat && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** How far a hotel can be from the one whose place it borrows. */
const BORROW_METRES = 10_000;

/**
 * The divisions each hotel is in. A beach hotel can sit just outside the coastline in the data, so
 * one that is on no land takes its places from the nearest hotel in the same country that is.
 */
export function membership(hotels: Hotel[], hits: Hit[], divisions: Map<string, Division>): Map<string, Set<string>> {
  const land = new Set(hits.filter((h) => h.how === "land").map((h) => h.hotel));
  const of = new Map<string, Set<string>>(hotels.map((h) => [h.id, new Set<string>()]));
  for (const hit of hits) of.get(hit.hotel)?.add(hit.division);

  const ashore = hotels.filter((h) => land.has(h.id));
  const own = new Map([...of].map(([id, set]) => [id, [...set]]));
  for (const hotel of hotels) {
    if (land.has(hotel.id)) continue;
    let best: Hotel | undefined;
    let distance = BORROW_METRES;
    for (const other of ashore) {
      if (Math.abs(other.lat - hotel.lat) > 0.1 || (hotel.country && other.country !== hotel.country)) continue;
      const d = metres(hotel, other);
      if (d < distance) [best, distance] = [other, d];
    }
    for (const id of best ? own.get(best.id)! : []) {
      const kind = KIND[divisions.get(id)?.subtype ?? ""];
      if (kind && (kind !== "area" || distance < 1000)) of.get(hotel.id)!.add(id);
    }
  }

  // Everything above a place counts too, and the country at least comes from the address.
  const countries = new Map([...divisions.values()].filter((d) => KIND[d.subtype] === "country").map((d) => [d.country, d.id]));
  for (const hotel of hotels) {
    const set = of.get(hotel.id)!;
    for (const id of [...set]) for (const up of divisions.get(id)?.path ?? []) if (["country", "dependency", "region", "county"].includes(divisions.get(up)?.subtype ?? "")) set.add(up);
    // Puerto Rico, Hong Kong and the like are searched for by name, so they stand on their own.
    if ([...set].some((id) => divisions.get(id)?.subtype === "dependency")) for (const id of set) if (divisions.get(id)?.subtype === "country") set.delete(id);
    if (![...set].some((id) => KIND[divisions.get(id)?.subtype ?? ""] === "country")) {
      const country = countries.get(hotel.country);
      if (country) set.add(country);
    }
  }
  return of;
}

interface Draft {
  key: string;
  /** This place's source id and those of the twins merged into it. */
  keys: string[];
  region: Omit<Region, "id">;
  hotels: Set<string>;
  code: string;
  territory: boolean;
}

const RANK: Record<RegionKind, number> = { travel: 0, country: 1, city: 2, region: 3, county: 4, area: 5 };

export function buildRegions(hotels: Hotel[], hits: Hit[], list: Division[], travel: TravelRegion[], known: Record<string, string[]> = {}): { regions: Region[]; hotelRegions: Map<string, string[]>; ids: Record<string, string[]> } {
  const divisions = new Map(list.map((d) => [d.id, d]));
  const names = new Map(list.map((d) => [d.id, displayName(d)]));
  const drafts = new Map<string, Draft>();

  for (const [hotel, ids] of membership(hotels, hits, divisions)) {
    for (const id of ids) {
      const d = divisions.get(id);
      const kind = KIND[d?.subtype ?? ""];
      const shown = names.get(id);
      if (!d || !kind || !shown) continue;
      let draft = drafts.get(id);
      if (!draft) {
        const territory = d.path.some((up) => divisions.get(up)?.subtype === "dependency");
        const above = d.path.filter((up) => !(territory && divisions.get(up)?.subtype === "country")).filter((up) => up !== id && ["region", "country", "dependency"].includes(divisions.get(up)?.subtype ?? "")).reverse().map((up) => names.get(up)?.name ?? "");
        const city = kind === "area" ? d.path.filter((up) => up !== id && divisions.get(up)?.subtype === "locality").map((up) => names.get(up)?.name ?? "").at(-1) : undefined;
        const where = [...new Set([city ?? "", ...above])].filter((part) => part && part !== shown.name).join(", ");
        draft = { key: id, keys: [id.slice(0, 12)], region: { name: shown.name, where, kind, alias: shown.alias, pop: d.population ?? 0 }, hotels: new Set(), code: kind === "country" ? "" : kind === "region" ? d.country.toLowerCase() : (d.region ?? d.country).toLowerCase(), territory: d.subtype === "dependency" };
        drafts.set(id, draft);
      }
      draft.hotels.add(hotel);
    }
  }

  for (const t of travel) {
    const inside = new Set(hotels.filter((h) => inRing(h.lat, h.lon, t.ring)).map((h) => h.id));
    if (inside.size) drafts.set(`travel/${t.name}`, { key: `travel/${t.name}`, keys: [`travel/${t.name}`], region: { name: t.name, where: t.where, kind: "travel", alias: t.aliases, pop: 0 }, hotels: inside, code: "", territory: false });
  }

  const merged = mergeTwins([...drafts.values()]);
  // A place keeps the first id it ever had, even if it goes and comes back, so that a shared link
  // never turns into another town. `known` is every id a source place ever had, the latest last:
  // it can have two when it merged with a twin that already had its own.
  const given = new Map(Object.entries(known));
  const reserved = new Set([...given.values()].flat());
  const kept = new Map<Draft, string>();
  const taken = new Set<string>();
  // The place an id was made for goes first, then the one that has it now, then one that had it.
  for (const pick of [(ids: string[]) => (ids.length === 1 ? ids : []), (ids: string[]) => ids.slice(-1), (ids: string[]) => ids]) {
    for (const draft of merged) {
      if (kept.has(draft)) continue;
      const id = draft.keys.flatMap((key) => pick(given.get(key) ?? [])).find((old) => !taken.has(old));
      if (id) taken.add(id), kept.set(draft, id);
    }
  }
  const regions: Region[] = [];
  const hotelRegions = new Map<string, string[]>(hotels.map((h) => [h.id, []]));
  for (const draft of merged) {
    const base = [slug(draft.region.name), draft.code].filter(Boolean).join("-");
    const id = kept.get(draft) ?? [base, `${base}-${draft.key.slice(0, 4)}`, `${base}-${draft.key.slice(0, 8)}`].find((free) => !taken.has(free) && !reserved.has(free));
    if (!id) throw new Error(`No free id for ${base}`);
    taken.add(id);
    for (const key of draft.keys) given.set(key, [...(given.get(key) ?? []).filter((old) => old !== id), id]);
    regions.push({ id, ...draft.region });
    for (const hotel of draft.hotels) hotelRegions.get(hotel)!.push(id);
  }
  for (const ids of hotelRegions.values()) ids.sort();
  const ids = Object.fromEntries([...given].sort(([a], [b]) => (a < b ? -1 : 1)));
  return { regions: regions.sort(byId), hotelRegions, ids };
}

/**
 * The source often has a place several times over: Vienna the city and Vienna the state, Kyoto the
 * city and Kyoto the prefecture. Same name and mostly the same hotels is one place to a traveller.
 */
function mergeTwins(drafts: Draft[]): Draft[] {
  const groups = new Map<string, Draft[]>();
  const order = drafts.sort((a, b) => RANK[a.region.kind] - RANK[b.region.kind] || b.hotels.size - a.hotels.size || b.region.pop - a.region.pop || (a.key < b.key ? -1 : 1));
  for (const draft of order) {
    const key = fold(draft.region.name);
    const group = groups.get(key) ?? [];
    groups.set(key, group);
    const twin = group.find((other) => {
      const shared = [...draft.hotels].filter((h) => other.hotels.has(h)).length;
      const small = Math.min(draft.hotels.size, other.hotels.size);
      const both = draft.hotels.size + other.hotels.size - shared;
      return shared / both >= 0.5 || (other.territory && shared > 0) || (shared === small && draft.region.kind === other.region.kind) || (shared >= draft.hotels.size * 0.8 && draft.region.kind === "county" && other.region.kind === "city");
    });
    if (!twin) {
      group.push(draft);
      continue;
    }
    twin.keys.push(...draft.keys);
    for (const h of draft.hotels) twin.hotels.add(h);
    twin.region.pop = Math.max(twin.region.pop, draft.region.pop);
    twin.region.alias = [...new Set([...twin.region.alias, ...draft.region.alias])];
  }
  return [...groups.values()].flat();
}
