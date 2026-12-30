import { expect, test } from "vitest";
import type { Hotel } from "../../web/src/data.ts";
import { Pins, viewOf } from "./cluster.ts";

const hotel = (id: string, lat: number, lon: number, chain: Hotel["chain"] = "hyatt"): Hotel => ({ id, chain, brand: "Andaz", brandKey: `${chain}/Andaz`, name: id, street: "", area: "", lat, lon, web: "", seen: "2026-12-12", approx: false });
const WORLD = [-180, -80, 180, 80] as [number, number, number, number];

test("close hotels share a numbered pin that knows its chains", () => {
  const pins = new Pins([hotel("a", 43.77, 11.25), hotel("b", 43.771, 11.251, "hilton"), hotel("c", 48.2, 16.4)]);
  const [many, one] = pins.in(WORLD, 4).sort((a, b) => b.count - a.count);
  expect([many!.count, many!.mix!.hyatt, many!.mix!.hilton]).toEqual([2, 1, 1]);
  expect(one!.hotel?.id).toBe("c");
  expect(pins.open(many!)).toMatchObject({ list: [{ id: "a" }, { id: "b" }] });
});

test("a big numbered pin zooms in, unless all of it is one spot", () => {
  const spread = new Pins(Array.from({ length: 12 }, (_, i) => hotel(`h${i}`, 43 + i / 100, 11)));
  expect(spread.open(spread.in(WORLD, 2)[0]!)).toHaveProperty("zoom");
  const tower = new Pins(Array.from({ length: 12 }, (_, i) => hotel(`h${i}`, 43, 11)));
  expect(tower.open(tower.in(WORLD, 2)[0]!)).toHaveProperty("list");
});

test("opening a hotel zooms until it stands alone, and no further than its neighbourhood", () => {
  const [a, b, c] = [hotel("a", 43.77, 11.25), hotel("b", 43.77, 11.35), hotel("c", 43.77, 11.35)];
  const pins = new Pins([a, b, c]);
  expect(pins.alone(a, 5)).toBeGreaterThan(5);
  expect(pins.alone(b, 5)).toBe(13);
});

test("pins on both sides of the date line show together", () => {
  const pins = new Pins([hotel("nadi", -17.8, 177.4), hotel("taveuni", -16.8, -179.9)]);
  for (const east of [182, -178]) expect(pins.in([176, -19, east, -16], 9).map((p) => p.key).sort()).toEqual(["nadi", "taveuni"]);
});

test("a place with one hotel opens on its neighbourhood, and a big one on all of it", () => {
  const [west, , east] = viewOf([hotel("a", 43.77, 11.25)], 372)!;
  expect(Math.log2((372 * 360) / (512 * (east - west)))).toBeCloseTo(13);
  expect((west + east) / 2).toBeCloseTo(11.25);
  expect(viewOf([hotel("a", 43, 11), hotel("b", 44, 12)], 372)).toEqual([11, 43, 12, 44]);
  expect(viewOf([], 372)).toBeNull();
});

test("a numbered pin knows which hotels it stands for, however far apart they are", () => {
  const [a, b, c] = [hotel("a", 40, -100), hotel("b", 44, -96), hotel("c", -30, 20)];
  const pins = new Pins([a, b, c]);
  const many = pins.in(WORLD, 1).find((p) => p.count === 2)!;
  expect([a, b, c].map((h) => pins.holds(many, h, 1))).toEqual([true, true, false]);
});
