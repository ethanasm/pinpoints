import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { byWeather, Climate, CLIMATE_FORMAT, isDry, isWarm, type ClimateFile, type Typical } from "./climate.ts";

const atlas = JSON.parse(readFileSync(join(import.meta.dirname, "../web/e2e/atlas/expected.json"), "utf8")).later as { april: Record<string, { high: number; rainy: number } | null> } & Record<string, string[]>;
const only = (month: number, value: number) => Array.from({ length: 12 }, (_, i) => (i === month - 1 ? value : 999));
const file: ClimateFile = {
  format: CLIMATE_FORMAT, license: "", source: "", years: [1991, 2020], built: "2027-01-01",
  airports: Object.entries(atlas.april).flatMap(([code, april]) => (april ? [[code, only(4, Math.round(((april.high - 32) / 1.8) * 10)), null, only(4, april.rainy)] as ClimateFile["airports"][number]] : [])),
};
const climate = new Climate(file);
const april = (code: string) => climate.at(code, 4);
const month = (rest: Partial<Typical>): Typical => ({ high: null, rain: null, rainy: null, ...rest });
const celsius = (f: number) => (f - 32) / 1.8;

test("April warm and dry finds what was worked out by hand", () => {
  const places = atlas["P10 SFO, hyatt or marriott"]!;
  const { fits, not, unknown } = byWeather(places, april, { warm: true, dry: true });
  expect(fits).toEqual(atlas["P13 and April warm and dry, without the alliance"]);
  expect([not, unknown]).toEqual([["ORD"], ["SEA"]]);
});

test("picking a month alone leaves every place in", () => {
  const places = ["DEN", "ORD", "SEA"];
  expect(byWeather(places, april, {}).fits).toEqual(places);
});

test("a month is its own, January first and December last", () => {
  const all = new Climate({ ...file, airports: [["SYD", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => m * 10), null, null]] });
  expect([1, 6, 12].map((m) => all.at("SYD", m).high)).toEqual([1, 6, 12]);
  expect([0, 13].map((m) => all.at("SYD", m).high)).toEqual([null, null]);
});

test("both ends count, in the whole degrees that are shown", () => {
  expect([64, 65, 85, 86].map((f) => isWarm(month({ high: celsius(f) })))).toEqual([false, true, true, false]);
  expect([64.4, 64.6, 85.4, 85.6].map((f) => isWarm(month({ high: celsius(f) })))).toEqual([false, true, true, false]);
  expect([0, 5, 6].map((rainy) => isDry(month({ rainy })))).toEqual([true, true, false]);
});

test("no figure is unknown, never zero, even with the rain in millimetres at hand", () => {
  expect(april("SEA")).toEqual(month({}));
  expect(isDry(month({ rain: 0 }))).toBeNull();
  expect(isWarm(month({ rainy: 0 }))).toBeNull();
  expect(april("DEN").rain).toBeNull();
});

test("one clear no settles it, though the other figure is unknown", () => {
  const places = [month({ high: 0 }), month({ high: 20 }), month({ rainy: 20 })];
  expect(byWeather(places, (p) => p, { warm: true, dry: true })).toEqual({ fits: [], not: [places[0], places[2]], unknown: [places[1]] });
});

test("without a file, or with one of another shape, everything is unknown and nothing breaks", () => {
  for (const broken of [null, {}, { airports: {} }, { airports: [] }, { ...file, airports: [null] }, { ...file, format: CLIMATE_FORMAT + 1 }]) {
    const none = new Climate(broken as ClimateFile | null);
    expect([none.there, none.at("DEN", 4)]).toEqual([false, month({})]);
  }
  expect([climate.there, climate.years]).toEqual([true, [1991, 2020]]);
});
