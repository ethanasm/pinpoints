import { expect, test } from "vitest";
import { areaBox, holds } from "../../shared/geo.ts";
import type { Hotel } from "../../web/src/data.ts";
import { areaAround } from "../../web/src/found.ts";
import { around, further, miles, milesTo, REACHES } from "./near.ts";

const PARIS = { lat: 48.8716, lon: 2.332 };
/** A hotel this many miles north. */
const north = (from: typeof PARIS, away: number, chain = "hyatt") => ({ id: `${chain}:${away}`, chain, lat: from.lat + (away * 1.609344) / 111.2, lon: from.lon }) as Hotel;
/** Reads an area as the data does. */
const reader = (all: Hotel[], asked: string[] = []) => async (area: string) => {
  asked.push(area);
  return all.filter((h) => holds(areaBox(area)!, h));
};
const many = (n: number, away: number, chain?: string) => Array.from({ length: n }, (_, i) => north(PARIS, away + i / 100, chain));

test("stops at the first reach with enough hotels, closest first", async () => {
  const asked: string[] = [];
  const found = await around(PARIS, 0, () => true, reader([...many(5, 4), ...many(4, 1), ...many(3, 30)], asked));
  expect(found.miles).toBe(5);
  expect(found.hotels).toHaveLength(9);
  expect(found.hotels[0]!.id).toBe("hyatt:1");
  expect(asked).toHaveLength(2);
});

test("looks further for the programs that are ticked, and keeps the other hotels for the filters", async () => {
  const found = await around(PARIS, 0, (h) => h.chain === "rosewood", reader([...many(20, 1), ...many(8, 40, "rosewood")]));
  expect(found.miles).toBe(50);
  expect(found.hotels).toHaveLength(28);
  // The map opens on where you are and the ones that are ticked.
  expect(found.opening).toHaveLength(9);
  expect(found.opening.slice(1).every((h) => (h as Hotel).chain === "rosewood")).toBe(true);
});

test("gives what there is at the furthest reach", async () => {
  const found = await around(PARIS, 0, () => true, reader([north(PARIS, 200)]));
  expect(found).toMatchObject({ miles: REACHES.at(-1), hotels: [{ id: "hyatt:200" }] });
});

test("goes at least as far as asked, but not into the corners of the square", async () => {
  const corner = { id: "hyatt:corner", chain: "hyatt", lat: PARIS.lat + 0.13, lon: PARIS.lon + 0.19 } as Hotel;
  const found = await around(PARIS, 10, () => true, reader([...many(9, 1), corner]));
  expect(found.miles).toBe(10);
  expect(holds(areaBox(areaAround(PARIS, 10))!, corner)).toBe(true);
  expect(found.hotels).toHaveLength(9);
});

test("works across the date line and at the poles", async () => {
  const taveuni = { lat: -16.8, lon: 179.98 };
  const over = { id: "ihg:x", chain: "ihg", lat: -16.8, lon: -179.98 } as Hotel;
  expect(milesTo(taveuni, over)).toBeLessThan(4);
  expect((await around(taveuni, 0, () => true, reader([over]))).hotels).toEqual([over]);
  for (const lat of [90, -90, 89.9]) for (const reach of REACHES) expect(areaBox(areaAround({ lat, lon: 10 }, reach))).not.toBeNull();
});

test("the words and the next step", () => {
  expect([0, 0.44, 9.94, 9.96, 12.4, 1234].map(miles)).toEqual(["0.1", "0.4", "9.9", "10", "12", "1,234"]);
  expect([further(0), further(25), further(250)]).toEqual([2, 50, undefined]);
});
