import { expect, test } from "vitest";
import type { Hotel } from "../../shared/data.ts";
import type { Run, Sighting } from "./atp.ts";
import { dedupe, drops, mergeRuns } from "./merge.ts";

const hotel = (id: string, more: Partial<Hotel> = {}): Hotel => ({ id: `hyatt:${id}`, chain: "hyatt", brand: "Hyatt Place", name: `Hyatt Place ${id}`, street: "", city: "", region: "", country: "US", lat: 40, lon: -75, web: "https://www.hyatt.com/", seen: "2026-01-01", src: "atp", ...more });
const run = (date: string, ...ids: string[]): Run => ({ date, hotels: ids.map((id) => hotel(id, { seen: date })) });
const ids = (list: Sighting[]) => list.map((h) => h.id.slice(6)).join("");

test("fills the gaps of one run from another and dates each hotel by its newest sighting", () => {
  const merged = mergeRuns([], [run("2026-12-05", "a", "b", "c"), run("2026-12-12", "b", "d")], "2026-12-29");
  expect(merged.map((h) => [h.id.slice(6), h.seen])).toEqual([["a", "2026-12-05"], ["b", "2026-12-12"], ["c", "2026-12-05"], ["d", "2026-12-12"]]);
});

test("keeps hotels that are in no recent run, from the committed list", () => {
  expect(ids(mergeRuns([hotel("z", { seen: "2026-06-01" })], [run("2026-12-12", "a")], "2026-12-29"))).toBe("az");
});

test("drops a hotel missing from three complete runs, but not from three partial ones", () => {
  const full = "abcdefghij".split("");
  const complete = ["2026-11-14", "2026-11-21", "2026-11-28"].map((d) => run(d, ...full));
  expect(ids(mergeRuns([hotel("z", { seen: "2026-11-07" })], complete, "2026-12-29"))).toBe("abcdefghij");
  expect(ids(mergeRuns([hotel("z", { seen: "2026-11-07" })], complete.slice(1), "2026-12-29"))).toBe("abcdefghijz");
  const partial = ["2026-11-21", "2026-11-28", "2026-12-05"].map((d) => run(d, "a", "b"));
  expect(ids(mergeRuns([hotel("z", { seen: "2026-11-14" })], [run("2026-11-14", ...full), ...partial], "2026-12-29"))).toBe("abcdefghijz");
});

test("a window with only small runs does not count as complete against the committed list", () => {
  const before = "abcdefghij".split("").map((id) => hotel(id, { seen: "2026-10-01" }));
  const small = ["2026-12-05", "2026-12-12", "2026-12-19"].map((d) => run(d, "a", "b"));
  expect(ids(mergeRuns(before, small, "2026-12-29"))).toBe("abcdefghij");
});

test("two complete runs are enough to drop a hotel unseen for over 400 days, but age alone is not", () => {
  const old = "stuvwxyz".split("").map((id) => hotel(id, { seen: "2025-11-01" }));
  expect(ids(mergeRuns(old, [run("2026-12-12", "s", "t")], "2026-12-29"))).toBe("stuvwxyz");
  const full = "abcdefgh".split("");
  expect(ids(mergeRuns(old, [run("2026-12-12", ...full)], "2026-12-29"))).toBe("abcdefghstuvwxyz");
  expect(ids(mergeRuns(old, [run("2026-12-12", ...full), run("2026-12-19", ...full)], "2026-12-29"))).toBe("abcdefgh");
});

test("keeps the older position and address when a newer sighting has none", () => {
  const blank: Run = { date: "2026-12-12", hotels: [{ ...hotel("a", { seen: "2026-12-12" }), lat: null, lon: null, country: "" }] };
  expect(mergeRuns([hotel("a")], [blank], "2026-12-29")[0]).toMatchObject({ lat: 40, country: "US", seen: "2026-12-12" });
});

test("one hotel under two codes is kept once, and two hotels in one building stay two", () => {
  const list = [hotel("old", { name: "Hyatt Place Reno" }), hotel("new", { name: "Hyatt Place, Reno", seen: "2026-12-12", lat: 40.001 }), hotel("house", { name: "Hyatt House Reno" }), hotel("far", { name: "Hyatt Place Reno", lat: 41 })];
  expect(dedupe(list).map((h) => h.id)).toEqual(["hyatt:far", "hyatt:house", "hyatt:new"]);
});

test("reports a chain that falls by more than 10%, or vanishes", () => {
  expect(drops({ hilton: 1000, hyatt: 100 }, { hilton: 900, hyatt: 89 })).toEqual(["hyatt: 100 to 89"]);
  expect(drops({ rosewood: 42 }, {})).toEqual(["rosewood: 42 to 0"]);
});
