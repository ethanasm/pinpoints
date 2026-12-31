// Checks on the committed data itself. The weekly job runs these before it commits.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { CHAINS } from "../../shared/chains.ts";
import type { Hotel, Region } from "../../shared/data.ts";
import { searchKey } from "../../shared/text.ts";
import { countByChain, metres } from "./merge.ts";

const read = <T>(name: string) => JSON.parse(readFileSync(join(import.meta.dirname, "../../data", name), "utf8")) as T;
const { hotels } = read<{ hotels: Hotel[] }>("hotels.json");
const { regions } = read<{ regions: Region[] }>("regions.json");
const places = new Map(read<{ hotels: [string, ...string[]][] }>("hotel-regions.json").hotels.map(([id, ...of]) => [id, of]));

const named = (name: string, where: string) => regions.filter((r) => r.name === name && r.where.includes(where));
const inside = (id: string) => hotels.filter((h) => places.get(h.id)!.includes(id));

test("every hotel is complete, unique and somewhere", () => {
  const chains = new Set<string>(CHAINS.map((c) => c.id));
  const bad = hotels.filter((h) => !chains.has(h.chain) || !h.id.startsWith(`${h.chain}:`) || !h.name || !h.brand || !/^[A-Z]{2}$/.test(h.country) || Math.abs(h.lat) > 90 || Math.abs(h.lon) > 180 || !h.web.startsWith("https://") || !/^\d{4}-\d\d-\d\d$/.test(h.seen) || !places.get(h.id)?.length);
  expect(bad.map((h) => h.id)).toEqual([]);
  expect(hotels.filter((h) => JSON.stringify(h).includes("${") || [h.name, h.street, h.city, h.region].some((v) => /\S@\S+\.\w/.test(v)) || /\(opening/i.test(h.name)).map((h) => h.id)).toEqual([]);
  expect(new Set(hotels.map((h) => h.id)).size).toBe(hotels.length);
  // Real codes, not Overture's own. XK is what everyone uses for Kosovo.
  expect(hotels.filter((h) => /^(X[^K]|UK|ZZ)$/.test(h.country)).map((h) => h.id)).toEqual([]);
});

test("Hilton's and Marriott's links lead to pages in English", () => {
  expect(hotels.map((h) => h.web).filter((web) => /(?:hilton|marriott)\.com\/(?!en\/)[a-z]{2}(?:-[a-z0-9]+)*\//i.test(web))).toEqual([]);
});

test("every region id is on record, so it is never given to another place", () => {
  const known = new Set(Object.values(read<Record<string, string[]>>("region-ids.json")).flat());
  expect(regions.filter((r) => !known.has(r.id)).map((r) => r.id)).toEqual([]);
});

test("every chain is there, and not a fragment of itself", () => {
  // Low on purpose. The build is what stops a 10% fall, and it can be told to accept one.
  const counts = countByChain(hotels);
  const least = { marriott: 7000, hilton: 6000, hyatt: 1000, ihg: 5000, accor: 4000, fourseasons: 100, rosewood: 30, auberge: 25, wyndham: 6000, onehotels: 12 };
  for (const [chain, n] of Object.entries(least)) expect(counts[chain as keyof typeof least], chain).toBeGreaterThan(n);
});

test("the Marriott brands the scraper skips are filled in", () => {
  for (const brand of ["Autograph Collection", "The Luxury Collection", "Tribute Portfolio", "JW Marriott", "Westin", "W Hotels"]) expect(hotels.filter((h) => h.brand === brand).length, brand).toBeGreaterThan(50);
});

test("region ids are unique, and every region has a hotel", () => {
  const used = new Set([...places.values()].flat());
  expect(new Set(regions.map((r) => r.id)).size).toBe(regions.length);
  expect(regions.filter((r) => !used.has(r.id))).toEqual([]);
  expect([...used].filter((id) => !regions.some((r) => r.id === id))).toEqual([]);
});

test("Maui is Maui, and has its beach hotels", () => {
  expect(regions.filter((r) => r.name === "Maui County")).toEqual([]);
  const [maui] = named("Maui", "Hawaii");
  expect(inside(maui!.id).map((h) => h.id)).toContain("fourseasons:maui");
  expect(inside(maui!.id).length).toBeGreaterThan(18);
});

test("London is one big city, though the source has no outline for it", () => {
  const [london] = named("London", "England");
  expect(london!.pop).toBeGreaterThan(8_000_000);
  expect(inside(london!.id).length).toBeGreaterThan(100);
});

test("a city includes the hotels that use its name in their address", () => {
  // Most of the Las Vegas Strip is outside the city limits.
  expect(inside(named("Las Vegas", "Nevada")[0]!.id).length).toBeGreaterThan(50);
});

test("the travel regions people ask for by name are there", () => {
  for (const id of ["napa-valley", "amalfi-coast", "lake-tahoe", "french-riviera"]) expect(inside(id).length, id).toBeGreaterThan(3);
  expect(regions.filter((r) => r.kind === "travel").length).toBeGreaterThan(100);
});

test("islands and cities are found by the names travellers use", () => {
  const known = new Set(regions.flatMap((r) => [r.name, ...r.alias]).map(searchKey));
  for (const name of ["Mallorca", "Majorca", "Tenerife", "Gran Canaria", "Ibiza", "Koh Samui", "St. Louis", "Saint Louis", "Quebec City", "Czech Republic", "Big Island", "Holland", "NYC"]) expect(known.has(searchKey(name)), name).toBe(true);
});

test("the start screen's places are there", () => {
  for (const [name, where] of [["Tuscany", "Italy"], ["Los Cabos", "Mexico"], ["Hawaii Island", "Hawaii"], ["Maui", "Hawaii"], ["Vienna", "Austria"]] as const) expect(named(name, where).length, name).toBeGreaterThan(0);
});

test("every hand-checked hotel is in the build, where its list says it is", () => {
  for (const [chain, file] of [["fourseasons", "four-seasons.json"], ["rosewood", "rosewood.json"], ["auberge", "auberge.json"], ["onehotels", "one-hotels.json"]]) {
    const list = read<{ hotels: { id: string; lat: number; lon: number }[] }>(file!).hotels;
    for (const h of list) {
      const built = hotels.find((b) => b.id === `${chain}:${h.id}`);
      expect(built, h.id).toBeDefined();
      expect(metres(built!, h), h.id).toBeLessThan(1);
    }
  }
});

test("excluded hotels stay out, even once a source gives them a position", () => {
  const skip = new Set(read<{ exclude: string[] }>("extra.json").exclude);
  expect(hotels.filter((h) => skip.has(h.id)).map((h) => h.id)).toEqual([]);
});
