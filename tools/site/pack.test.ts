import { expect, test } from "vitest";
import type { Hotel, Region } from "../../shared/data.ts";
import { FEATURED, onStill } from "../../shared/featured.ts";
import type { PlacesFile, ShardFile } from "../../shared/packed.ts";
import { featured, pack, packCommitted } from "./pack.ts";

const hotel = (id: string, more: Partial<Hotel> = {}): Hotel => ({ id, chain: "hyatt", brand: "Andaz", name: id, street: "", city: "Siena", region: "", country: "IT", lat: 43.3, lon: 11.3, web: "https://hyatt.com", seen: "2026-12-12", src: "atp", ...more });
const region = (id: string, name: string, where: string, kind: Region["kind"], pop = 0): Region => ({ id, name, where, kind, alias: [], pop });
const regions = [region("italy", "Italy", "", "country"), region("tuscany-it", "Tuscany", "Italy", "region"), region("siena", "Siena", "Tuscany, Italy", "city", 50)];

const read = <T>(files: Map<string, string>, name: string) => JSON.parse(files.get(name)!) as T;

test("each place knows its count and the files its hotels are in", () => {
  const files = pack([hotel("hyatt:a"), hotel("hyatt:b", { country: "FR" })], regions, new Map([["hyatt:a", ["italy", "siena", "tuscany-it"]], ["hyatt:b", ["tuscany-it"]]]), "2026-12-29");
  const { places, shards, boxes, built } = read<PlacesFile>(files, "places.json");
  expect(built).toBe("2026-12-29");
  expect(boxes).toEqual([[11.3, 43.3, 11.3, 43.3], [11.3, 43.3, 11.3, 43.3]]);
  const tuscany = places.find((p) => p[0] === "tuscany-it")!;
  expect(tuscany[6]).toBe(2);
  expect(tuscany[7].map((i) => shards[i])).toEqual(["fr", "it"]);
  expect([...files.keys()].sort()).toEqual(["fr.json", "it.json", "places.json"]);
});

test("the address line uses the place's own name, not the source's spelling", () => {
  const files = pack([hotel("hyatt:a", { city: "シエーナ" })], regions, new Map([["hyatt:a", ["italy", "siena", "tuscany-it"]]]), "2026-12-29");
  expect(read<ShardFile>(files, "it.json").hotels[0]![4]).toBe("Siena, Tuscany, Italy");
});

test("a hotel in no city still says where it is", () => {
  const files = pack([hotel("hyatt:a", { city: "" })], regions, new Map([["hyatt:a", ["italy", "tuscany-it"]]]), "2026-12-29");
  expect(read<ShardFile>(files, "it.json").hotels[0]![4]).toBe("Tuscany, Italy");
});

test("dots land on the still, and hotels off the picture are left out", () => {
  const view = FEATURED[0]!;
  expect(onStill(view, view.lat, view.lon)).toEqual([50, 50]);
  const [left, top] = onStill(view, view.lat + 0.3, view.lon + 0.3)!;
  expect(left).toBeGreaterThan(50);
  expect(top).toBeLessThan(50);
  expect(onStill(view, view.lat + 20, view.lon)).toBeNull();
});

// Loose on purpose: this also runs on every weekly refresh, which it should only stop if the site
// would be broken.
test("the committed data packs into files a phone can load", () => {
  const { files } = packCommitted();
  const { places, shards } = read<PlacesFile>(files, "places.json");
  expect(places.length).toBeGreaterThan(10_000);
  expect(files.get("places.json")!.length).toBeLessThan(3_000_000);
  for (const shard of shards) expect(files.get(`${shard}.json`)!.length, shard).toBeLessThan(1_500_000);
  expect(places.every((p) => p[6] > 0 && p[7].length > 0)).toBe(true);
  const shown = featured(files);
  expect(shown.length).toBeGreaterThanOrEqual(4);
  for (const place of shown) expect(place.dots.length, place.id).toBeGreaterThan(2);
});
