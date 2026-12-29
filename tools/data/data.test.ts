// Checks on the committed data itself. The weekly job runs these before it commits.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { CHAINS } from "../../shared/chains.ts";
import type { Hotel, Region } from "../../shared/data.ts";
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
  expect(new Set(hotels.map((h) => h.id)).size).toBe(hotels.length);
});

test("every chain is there in about the size it says it is", () => {
  const counts = countByChain(hotels);
  const least = { marriott: 9000, hilton: 8500, hyatt: 1400, ihg: 6500, accor: 5200, fourseasons: 130, rosewood: 38 };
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

test("the start screen's places are there", () => {
  for (const [name, where] of [["Tuscany", "Italy"], ["Los Cabos", "Mexico"], ["Hawaii Island", "Hawaii"], ["Maui", "Hawaii"], ["Vienna", "Austria"]] as const) expect(named(name, where).length, name).toBeGreaterThan(0);
});

test("every hand-checked hotel is in the build, on dry land with the rest of its country", () => {
  for (const file of ["four-seasons.json", "rosewood.json"]) {
    const list = read<{ hotels: { id: string; lat: number; lon: number }[] }>(file).hotels;
    const chain = file === "rosewood.json" ? "rosewood" : "fourseasons";
    for (const h of list) {
      const built = hotels.find((b) => b.id === `${chain}:${h.id}`);
      expect(built, h.id).toBeDefined();
      expect(metres(built!, h), h.id).toBeLessThan(1);
    }
  }
});
