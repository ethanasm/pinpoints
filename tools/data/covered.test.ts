import { expect, test } from "vitest";
import type { Run, Sighting } from "./atp.ts";
import { coverage, PAGE, surrounded } from "./covered.ts";
import { mergeRuns } from "./merge.ts";

const hotel = (id: string, lat: number, lon: number, more: Partial<Sighting> = {}): Sighting => ({ id: `hilton:${id}`, chain: "hilton", brand: "Tru", name: `Tru ${id}`, street: "", city: "", region: "TX", country: "US", lat, lon, web: "https://www.hilton.com/", seen: "2026-01-03", src: "atp", ...more });
const run = (date: string, hotels: Sighting[]): Run => ({ date, hotels: hotels.map((h) => ({ ...h, seen: date })) });

/** A grid of hotels about 11 km apart, centred on 30, -100. */
const grid = (size: number, more: Partial<Sighting> = {}) => Array.from({ length: size * size }, (_, i) => hotel(`g${i}`, 30 + (Math.floor(i / size) - (size - 1) / 2) / 10, -100 + ((i % size) - (size - 1) / 2) / 10, more));
const far = (h: Sighting) => Math.hypot(h.lat! - 30, h.lon! + 100);
/** What Hilton gives for a big state: the hotels nearest the middle. */
const middle = (all: Sighting[]) => [...all].sort((a, b) => far(a) - far(b)).slice(0, PAGE);

const DATES = ["2026-06-06", "2026-07-04", "2026-08-01"];
const left = (known: Sighting[], listed: Sighting[], dates = DATES) => new Set(mergeRuns(known, dates.map((d) => run(d, listed)), "2026-12-29", true).map((h) => h.id));

test("inside an outline, or not", () => {
  const square: [number, number][] = [[0, 0], [2, 0], [2, 2], [0, 2], [1, 1]];
  expect(surrounded([1, 0.5], square)).toBe(true);
  expect(surrounded([3, 1], square)).toBe(false);
  expect(surrounded([1, 0], [[0, 0], [2, 0]])).toBe(false);
});

test("in a state cut short at the page limit, keeps every hotel beyond the cut", () => {
  const all = grid(20);
  expect(middle(all)).toHaveLength(PAGE);
  expect(left(all, middle(all)).size).toBe(all.length);
});

test("in the same state, drops a closed hotel in the part that was listed, after three runs", () => {
  const all = grid(20);
  const closed = hotel("closed", 30.02, -100.02);
  expect(left([...all, closed], middle(all)).has(closed.id)).toBe(false);
  expect(left([...all, closed], middle(all), DATES.slice(1)).has(closed.id)).toBe(true);
});

test("a full page with an unreadable record doesn't pass for a whole state", () => {
  const all = grid(20).sort((a, b) => far(a) - far(b)).slice(0, 160);
  expect(left(all, middle(all).slice(0, PAGE - 1)).size).toBe(all.length);
});

test("three covering runs count only if they span four weeks", () => {
  const all = grid(4);
  const closed = hotel("closed", 30.02, -100.02);
  expect(left([...all, closed], all, ["2026-11-07", "2026-11-14", "2026-12-04"]).has(closed.id)).toBe(true);
  expect(left([...all, closed], all, ["2026-11-07", "2026-11-14", "2026-12-05"]).has(closed.id)).toBe(false);
});

test("two covering runs are never enough, however old the hotel is", () => {
  const all = grid(4);
  const old = hotel("old", 30.02, -100.02, { seen: "2025-06-01" });
  expect(left([...all, old], all, DATES.slice(0, 2)).has(old.id)).toBe(true);
});

test("a state listed whole covers its remote hotels too, but a state that failed covers none", () => {
  const all = grid(4, { region: "MT" });
  const remote = hotel("remote", 45, -110, { region: "MT" });
  expect(left([...all, remote], all).has(remote.id)).toBe(false);
  const other = [hotel("other", 20, -80, { region: "FL" })];
  expect(left([...all, remote], other).size).toBe(all.length + 2);
});

test("elsewhere, a city whose page is missing keeps its hotels however complete the country is", () => {
  const all = grid(9, { country: "CN", region: "" });
  const city = [hotel("t1", 28.6, 121.4), hotel("t2", 28.65, 121.45), hotel("t3", 28.55, 121.35), hotel("t4", 28.62, 121.3), hotel("t5", 28.6, 121.38)].map((h) => ({ ...h, country: "CN", region: "" }));
  expect(left([...all, ...city], all).size).toBe(all.length + city.length);
});

test("a hotel with no position is only covered by a whole state", () => {
  const all = grid(4);
  const lost = { ...hotel("lost", 0, 0), lat: null, lon: null };
  expect(coverage([...all, lost])(lost, run("2026-06-06", all))).toBe(true);
  expect(coverage([...all, lost])(lost, run("2026-06-06", all.slice(0, 8)))).toBe(false);
});

test("a chain that isn't scraped by place still needs complete runs", () => {
  const all = grid(20);
  const closed = hotel("closed", 30.02, -100.02);
  const runs = DATES.map((d) => run(d, middle(all)));
  // The committed list is far bigger than any run, so none is complete.
  expect(mergeRuns([...all, closed], runs, "2026-12-29").map((h) => h.id)).toContain(closed.id);
});
