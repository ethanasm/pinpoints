import { expect, test } from "vitest";
import type { Hotel } from "../../web/src/data.ts";
import { Pins } from "./cluster.ts";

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
  expect(pins.in([176, -19, 182, -16], 9).map((p) => p.key).sort()).toEqual(["nadi", "taveuni"]);
});
