import { expect, test } from "vitest";
import { choose, gap, heightOf } from "./near.ts";
import { fromDays, fromNormals, station } from "./normals.ts";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const two = (n: number) => String(n).padStart(2, "0");
/** Days 1 to `days` of every month of these years, as Meteostat has them: date, mean, low, high, rain. */
const days = (from: number, to: number, high: (day: number) => string, rain: (day: number) => string, each = 28) => {
  const out: string[] = [];
  for (let y = from; y <= to; y++) for (const m of MONTHS) for (let d = 1; d <= each; d++) out.push(`${y}-${two(m)}-${two(d)},,,${high(d)},${rain(d)},,,,,,`);
  return out.join("\n");
};

test("normals are read for 1991 to 2020 alone", () => {
  const old = MONTHS.map((m) => `1961,1990,${m},-9,-5,999,,,`);
  const now = MONTHS.map((m) => `1991,2020,${m},0,${m + 0.5},${m * 10},,,`);
  expect(fromNormals([...old, ...now, ""].join("\n"))).toEqual({ high: MONTHS.map((m) => m + 0.5), rain: MONTHS.map((m) => m * 10) });
  expect(fromNormals(old.join("\n"))).toEqual({ high: null, rain: null });
});

test("a month without its rain leaves the rain unknown, and the highs as they are", () => {
  const { high, rain } = fromNormals(MONTHS.map((m) => `1991,2020,${m},0,10,${m === 6 ? "" : 0},,,`).join("\n"));
  expect([high?.length, rain]).toEqual([12, null]);
  expect(fromNormals(MONTHS.slice(1).map((m) => `1991,2020,${m},0,10,5,,,`).join("\n")).high).toBeNull();
});

test("days make averages for a whole month, and a day with 1 mm is rainy", () => {
  // Of 28 days, 7 have 1 mm, 7 have 0.9 and the rest none.
  const made = fromDays(days(1991, 2020, (d) => (d % 2 ? "10" : "20"), (d) => (d <= 7 ? "1.0" : d <= 14 ? "0.9" : "0")));
  expect(made.high![0]).toBeCloseTo(15);
  expect([made.rainy![0], made.rainy![1], made.rainy![3]]).toEqual([31 / 4, 28.25 / 4, 30 / 4]);
  expect(made.rain![0]).toBeCloseTo((31 * 7 * 1.9) / 28);
});

test("days that nobody measured are not dry ones", () => {
  // Rain on every day that has a figure, which is every one but three.
  const made = fromDays(days(1991, 2020, () => "", (d) => (d <= 3 ? "" : "5")));
  expect(made.high).toBeNull();
  expect(made.rainy![0]).toBeCloseTo(31);
  expect(fromDays(days(1991, 2020, () => "", (d) => (d <= 4 ? "" : "5"))).rainy).toBeNull();
});

test("too few years say nothing, and years outside the thirty don't count", () => {
  const years = (from: number, to: number) => fromDays(days(from, to, () => "10", () => "0"));
  expect([years(2001, 2009).high, years(2001, 2010).high?.length]).toEqual([null, 12]);
  expect([years(2001, 2014).rainy, years(2001, 2015).rainy?.length]).toEqual([null, 12]);
  expect(years(2012, 2030).high).toBeNull();
});

const flat = (n: number) => MONTHS.map(() => n);

test("rainy days are dropped when the days add up to far less than the normals", () => {
  const of = (rain: number) => ({ high: flat(9), rain: flat(rain), rainy: flat(3) });
  expect(station({ high: flat(20), rain: flat(100) }, of(10))).toEqual({ high: flat(20), rain: flat(100), rainy: null, proven: true });
  expect(station({ high: null, rain: flat(100) }, of(90))).toEqual({ high: flat(9), rain: flat(100), rainy: flat(3), proven: true });
  expect(station({ high: null, rain: null }, of(10))).toEqual({ ...of(10), proven: false });
  // In a desert the difference is small, but none at all is still wrong.
  expect(station({ high: null, rain: flat(2) }, of(0)).rainy).toBeNull();
});

test("a station far away, or much higher, can't speak for an airport", () => {
  const place = { lat: 40, lon: 0, height: 100 };
  expect(gap(place, { lat: 40.5, lon: 0, height: 100 })).toBeCloseTo(55.6);
  expect(gap(place, { lat: 40.7, lon: 0, height: 100 })).toBeNull();
  expect(gap(place, { lat: 40, lon: 0, height: 350 })).toBe(62.5);
  expect(gap(place, { lat: 40, lon: 0, height: 351 })).toBeNull();
  // Across the date line, as in Fiji.
  expect(gap({ lat: 0, lon: 179.9, height: 0 }, { lat: 0, lon: -179.9, height: 0 })).toBeCloseTo(22.24);
});

test("a height of 0 among hills is one that nobody knows", () => {
  const at = (height: number, lat = 40): { lat: number; lon: number; height: number } => ({ lat, lon: 0, height });
  const hills = [at(1400), at(1500), at(1700), at(0), at(5, 41)];
  expect([heightOf(at(0), hills), heightOf(at(20), hills), heightOf(at(0), [at(5), at(60), at(900)]), heightOf(at(0), [])]).toEqual([1500, 20, 0, 0]);
});

const some = (high: number | null, rain: number | null, rainy: number | null, proven = true) => ({ high: high === null ? null : flat(high), rain: rain === null ? null : flat(rain), rainy: rainy === null ? null : flat(rainy), proven });
const pick = (...stations: ReturnType<typeof some>[]) => {
  const { high, rain, rainy } = choose(stations.map((s, i) => ({ gap: i, station: s })).reverse());
  return [high?.[0], rain?.[0], rainy?.[0]];
};

test("each figure is from the nearest station that has it", () => {
  expect(pick(some(null, 100, 9), some(20, 100, 8))).toEqual([20, 100, 9]);
  expect(pick()).toEqual([undefined, undefined, undefined]);
});

test("rainy days come from the next station only if it gets about as much rain", () => {
  expect(pick(some(20, 100, null), some(20, 200, 15), some(20, 90, 8))).toEqual([20, 100, 8]);
  expect(pick(some(20, 100, null), some(20, 200, 15))).toEqual([20, 100, undefined]);
});

test("rain added up from days counts only if a published normal nearby agrees", () => {
  expect(pick(some(20, 0, 0, false))).toEqual([20, undefined, undefined]);
  expect(pick(some(20, 0, 0, false), some(20, 100, 9))).toEqual([20, 100, 9]);
  expect(pick(some(20, 95, 8, false), some(20, 100, 9))).toEqual([20, 95, 8]);
});
