import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, test, vi } from "vitest";
import { Climate, fahrenheit, type ClimateFile, type ClimateIndex } from "../../shared/climate.ts";
import { climateFiles } from "./climate.ts";

const served = climateFiles();
const index = JSON.parse(served.get("data/climate.json")!) as ClimateIndex;
const body = served.get(index.path.slice(1))!;
const file = JSON.parse(body) as ClimateFile;
const climate = new Climate(file);

test("the index leads to the file, and says how much is in it", () => {
  expect([index.path, index.built, index.airports]).toEqual([`/data/${index.version}/climate.json`, file.built, file.airports.length]);
  expect([file.years, file.license.startsWith("CC BY 4.0"), file.source.includes("Meteostat")]).toEqual([[1991, 2020], true, true]);
  expect(gzipSync(body).length).toBeLessThan(150_000);
});

// Not checked against the airports, which change every week: one that is gone must not hold up the site.
test("every airport is there once, and every figure is possible", () => {
  expect(new Set(file.airports.map(([code]) => code)).size).toBe(file.airports.length);
  const fine = (months: number[] | null, low: number, high: number) => months === null || (months.length === 12 && months.every((n) => Number.isInteger(n) && n >= low && n <= high));
  expect(file.airports.filter(([, high, rain, rainy]) => (!high && !rain) || !fine(high, -450, 480) || !fine(rain, 0, 3000) || !fine(rainy, 0, 31) || (rainy && !rain)).map(([code]) => code)).toEqual([]);
});

test("most of the world has figures", () => {
  expect(file.airports.filter((row) => row[1]).length).toBeGreaterThan(2000);
  expect(file.airports.filter((row) => row[3]).length).toBeGreaterThan(1200);
});

// From the normals that the weather services gave the WMO (NCEI accession 0253808, TMAX), and not from this file.
test.each([["DEN", 7, 90], ["ORD", 1, 32], ["MIA", 1, 76], ["LHR", 7, 75], ["SIN", 4, 90], ["SYD", 1, 82], ["SYD", 7, 64], ["DXB", 8, 107]])("%s in month %i is about %i °F", (code, month, f) => {
  expect(Math.abs(fahrenheit(climate.at(code, month).high!) - f)).toBeLessThanOrEqual(3);
});

test("no file, or a broken one, leaves the weather out of the build and nothing else", () => {
  const folder = mkdtempSync(join(tmpdir(), "climate-"));
  expect(climateFiles(folder).size).toBe(0);
  writeFileSync(join(folder, "climate.json"), "{\"airports\":");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(climateFiles(folder).size).toBe(0);
  expect(warn).toHaveBeenCalledOnce();
});
