import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { weekly, type Week } from "../../shared/flights.ts";
import { findDay, places, untar } from "./archive.ts";
import { findEnds, type Airport, type Pair, finder } from "./ends.ts";
import { changes, problems } from "./gates.ts";
import { cut, fromLine, legsOf, toLine, type Leg } from "./legs.ts";
import { fields, Sales } from "./sold.ts";
import { cityOf } from "./sources.ts";
import { freighters, tally, type Airlines } from "./tally.ts";
import { dayIn, daysOf, lastWeeks } from "./weeks.ts";

const airlines = JSON.parse(readFileSync(new URL("../../data/airlines.json", import.meta.url), "utf8")) as Airlines;

// --- The archive ---

test("a day near New Year is looked for in both years' repositories", () => {
  const years = (day: string) => [...new Set(places(day).map((url) => /history_(\d+)/.exec(url)![1]))];
  expect(years("2026-12-20")).toEqual(["2026"]);
  expect(years("2026-12-31")).toEqual(["2026", "2027"]);
  expect(years("2027-01-02")).toEqual(["2027", "2026"]);
});

test("the server that caught more of the day is used, with all its parts", async () => {
  const sizes = new Map([["prod-0.tar.aa", 900], ["staging-0.tar.aa", 2000], ["staging-0.tar.ab", 500]]);
  const parts = await findDay("2026-05-07", async (url) => sizes.get(url.split("readsb-").at(-1)!));
  expect(parts.map((p) => p.size)).toEqual([2000, 500]);
  expect(await findDay("2026-05-06", async () => undefined)).toEqual([]);
});

function tar(files: [string, string][], end = true): Uint8Array {
  const blocks: Buffer[] = [];
  for (const [name, body] of files) {
    const header = Buffer.alloc(512);
    header.write(name, 0);
    header.write(body.length.toString(8).padStart(11, "0"), 124);
    header.write("0", 156);
    blocks.push(header, Buffer.concat([Buffer.from(body), Buffer.alloc((512 - (body.length % 512)) % 512)]));
  }
  if (end) blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}
async function* drip(bytes: Uint8Array, size: number) {
  for (let i = 0; i < bytes.length; i += size) yield bytes.subarray(i, i + size);
}

test("a tar is read however it arrives, and one that was cut off is refused", async () => {
  const bytes = tar([["skip/me", "x".repeat(700)], ["traces/a", "hello"], ["traces/b", "y".repeat(512)]]);
  const found: string[] = [];
  for await (const { name, data } of untar(drip(bytes, 97), (n) => n.startsWith("traces"))) found.push(`${name} ${data.length}`);
  expect(found).toEqual(["traces/a 5", "traces/b 512"]);
  const broken = async () => { for await (const _ of untar(drip(tar([["traces/a", "hello"]], false), 97), () => true)); };
  await expect(broken()).rejects.toThrow("part way");
});

// --- Cutting a day into flights ---

type Point = Parameters<typeof cut>[0][number];
const point = (minutes: number, lat: number, lon: number, alt: number | "ground", flight?: string, flags = 0): Point => [minutes * 60, lat, lon, alt, 0, 0, flags, 0, flight ? { flight } : null];
const fly = (from: number, to: number, start: number, minutes: number, flight: string): Point[] => Array.from({ length: minutes / 5 + 1 }, (_, i) => point(start + i * 5, 40, from + ((to - from) * i * 5) / minutes, i === 0 || i * 5 === minutes ? 3000 : 35000, flight));

test("a landing ends a flight", () => {
  const legs = cut([...fly(0, 10, 0, 60, "AAL1"), point(62, 40, 10, "ground"), ...fly(10, 0, 120, 60, "AAL2")]);
  expect(legs.map((l) => [[...l.calls.keys()][0], l.ground1])).toEqual([["AAL1", true], ["AAL2", false]]);
});

test("a new flight number after a silence is a new flight, even with no landing seen", () => {
  // Out of range over the hub for two hours, during which it landed and left with another number.
  const legs = cut([...fly(0, 20, 0, 120, "CMP701"), ...fly(38, 60, 240, 120, "CMP702").map((p, i): Point => (i === 0 ? point(240, 40, 38, 35000) : p))]);
  expect(legs.map((l) => [...l.calls.keys()])).toEqual([["CMP701"], ["CMP702"]]);
  expect(legs[1]!.lon0).toBe(38);
});

test("military aircraft and private callsigns are left out, and a flight survives being written down", () => {
  const plane = (callsign: string, dbFlags = 0) => gzipSync(JSON.stringify({ icao: "abc123", r: "N1", t: "B738", dbFlags, timestamp: 1000, trace: fly(0, 10, 0, 60, callsign) }));
  expect(legsOf(plane("N123AB"))).toEqual([]);
  expect(legsOf(plane("AAL1", 1))).toEqual([]);
  const [leg] = legsOf(plane("AAL1"));
  expect(leg).toMatchObject({ callsign: "AAL1", t0: 1000, reg: "N1" });
  expect(fromLine(toLine(leg!))).toEqual(leg);
});

// --- Finding the ends ---

const PORTS: Airport[] = [{ code: "SFO", lat: 37.62, lon: -122.38 }, { code: "JFK", lat: 40.64, lon: -73.78 }, { code: "LHR", lat: 51.47, lon: -0.45 }];
const leg = (callsign: string, from: [number, number, number], to: [number, number, number], t0: number, hours: number, hex = "a"): Leg => ({ hex, reg: "", type: "B738", callsign, t0, lat0: from[0], lon0: from[1], alt0: from[2], ground0: false, t1: t0 + hours * 3600, lat1: to[0], lon1: to[1], alt1: to[2], ground1: false, top: 36000 });
const SFO: [number, number, number] = [37.65, -122.3, 1500];
const JFK: [number, number, number] = [40.66, -73.8, 1500];
const HIGH: [number, number, number] = [41, -90, 36000];

test("ends come from what was seen, then from the same callsign on another day", () => {
  const list = new Map<string, Pair[]>();
  const flights = findEnds([leg("UAL1", SFO, JFK, 0, 5), leg("UAL1", SFO, HIGH, 90_000, 3, "b"), leg("UAL9", SFO, HIGH, 0, 3, "c")], PORTS, list);
  expect(flights.map((f) => `${f.callsign} ${f.from}-${f.to} ${f.how}`)).toEqual(["UAL1 SFO-JFK seen", "UAL1 SFO-JFK callsign"]);
  const listed = findEnds([leg("UAL9", SFO, HIGH, 0, 3)], PORTS, new Map([["UAL9", [["SFO", "JFK"]]]]));
  expect(listed[0]).toMatchObject({ to: "JFK", how: "list" });
});

test("a flight split by midnight or an ocean is one flight, and impossible speeds are none", () => {
  expect(findEnds([leg("BAW1", JFK, [48, -40, 37000], 0, 3), leg("BAW1", [50, -20, 37000], [51.5, -0.6, 1000], 3 * 3600 + 5400, 2)], PORTS, new Map())).toMatchObject([{ from: "JFK", to: "LHR", how: "seen" }]);
  expect(findEnds([leg("UAL1", SFO, JFK, 0, 1)], PORTS, new Map())).toEqual([]);
});

test("the same flight seen twice within hours counts once", () => {
  expect(findEnds([leg("UAL1", SFO, JFK, 0, 5, "a"), leg("UAL1", SFO, JFK, 1200, 5, "b")], PORTS, new Map())).toHaveLength(1);
});

// --- Weeks ---

test("weeks are whole ones, and each needs the days on both sides", () => {
  // A Tuesday: Monday's archive is out, so the week before is whole everywhere.
  expect(lastWeeks("2026-12-29")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"]);
  expect(lastWeeks("2026-12-28").at(-1)).toBe("2026-12-14");
  expect(daysOf("2026-12-21")).toEqual(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"]);
});

test("a daily evening flight counts seven times, whatever the time in London", () => {
  // 23:50 to 00:10 UTC, the afternoon in San Francisco.
  const times = Array.from({ length: 9 }, (_, i) => Date.parse("2026-12-20T23:55:00Z") / 1000 + i * 86_400 + (i % 2 ? 900 : -300));
  expect(times.map((t) => dayIn("2026-12-21", t, -122.4)).filter((d) => d !== undefined)).toEqual([0, 1, 2, 3, 4, 5, 6]);
});

// --- Who sells it ---

test("a regional flight goes to the airline that sells that flight number", () => {
  const sales = new Sales();
  for (let i = 0; i < 40; i++) {
    sales.add({ operator: "OO", major: "UA", number: 5300 + i, tail: "N1", from: "SFO", to: "BOI" });
    sales.add({ operator: "OO", major: "DL", number: 3900 + i, tail: "N2", from: "SLC", to: "BOI" });
  }
  expect(sales.majorOf("SKW5301", "", "SFO", "MFR")).toBe("UAL");
  expect(sales.majorOf("SKW5345", "", "SFO", "MFR")).toBe("UAL");
  expect(sales.majorOf("SKW1", "N2", "SLC", "MFR")).toBe("DAL");
  expect(sales.majorOf("SKW1", "", "XXX", "YYY")).toBeUndefined();
  expect(sales.majorOf("UAL1", "", "SFO", "BOI")).toBeUndefined();
});

test("quoted fields can hold commas", () => {
  expect(fields('1,"Paris (Orly, Val-de-Marne)",,"a ""b"""')).toEqual(["1", "Paris (Orly, Val-de-Marne)", "", 'a "b"']);
  expect(cityOf("Paris (Orly, Val-de-Marne)")).toBe("Paris");
});

// --- What counts ---

const flight = (callsign: string, from: string, to: string, extra: object = {}) => ({ callsign, from, to, how: "seen" as const, hex: callsign, reg: "", type: "B77W", at: Date.parse("2026-12-23T18:00:00Z") / 1000, ...extra });
const count = (flights: ReturnType<typeof flight>[], list = new Map<string, Pair[]>()) => tally("2026-12-21", flights, () => 0, airlines, new Sales(), list);

test("freight flown by passenger airlines is left out, by number, by aircraft and by type", () => {
  const { isFreight } = freighters([flight("KAL213", "ICN", "ANC", { hex: "f" }), flight("KAL9", "ANC", "ORD", { hex: "p" })], airlines.freight);
  expect(isFreight(flight("KAL213", "ICN", "ANC"))).toBe(true);
  expect(isFreight(flight("KAL9", "ANC", "ORD", { hex: "p" }))).toBe(false);
  // The same aircraft on a number that gives nothing away.
  expect(isFreight(flight("KAL9", "ANC", "ORD", { hex: "f" }))).toBe(true);
  expect(isFreight(flight("EVA9", "TPE", "ANC", { type: "B77L" }))).toBe(true);
  expect([...count([flight("EVA668", "TPE", "ANC"), flight("UAE9742", "HKG", "DWC"), flight("FDX1", "MEM", "ANC"), flight("UAL837", "SFO", "NRT")]).routes.keys()]).toEqual(["SFO-NRT UAL"]);
});

test("airlines sold under one name are one airline", () => {
  const { routes } = count([flight("KLC1", "AMS", "LCY"), flight("PVL7123", "YYZ", "YQB"), flight("PVL123", "YYT", "YHZ"), flight("ADY1", "AUH", "COK")]);
  expect([...routes.keys()]).toEqual(["AMS-LCY KLM", "YYZ-YQB ACA", "YYT-YHZ PVL", "AUH-COK ABY"]);
});

test("a route seen only in the public list needs its way back seen too", () => {
  const list = new Map<string, Pair[]>([["UAL1", [["SFO", "SIN"]]], ["UAL3", [["SFO", "MNL"]]]]);
  const { proven } = count([flight("UAL1", "SFO", "SIN", { how: "list" }), flight("UAL2", "SIN", "SFO"), flight("UAL3", "SFO", "MNL", { how: "list" })], list);
  expect([...proven].sort()).toEqual(["SFO-SIN UAL", "SIN-SFO UAL"]);
  // Nobody has a receiver at Bogotá, so neither way is ever seen at both ends.
  const bogota = new Map<string, Pair[]>([["AAL915", [["MIA", "BOG"]]], ["AAL916", [["BOG", "MIA"]]], ["AAL7", [["MIA", "CLO"]]]]);
  const both = count([flight("AAL915", "MIA", "BOG", { how: "list" }), flight("AAL916", "BOG", "MIA", { how: "list" }), flight("AAL7", "MIA", "CLO", { how: "list" })], bogota);
  expect([...both.proven].sort()).toEqual(["BOG-MIA AAL", "MIA-BOG AAL"]);
});

test("an airline nobody has classed is reported, and a private jet isn't", () => {
  const { unknown, routes } = count([flight("QXZ1", "SFO", "LAX"), flight("QXY1", "SFO", "LAX", { type: "GLF5" })]);
  expect([...unknown]).toEqual([["QXZ", 1]]);
  expect(routes.size).toBe(0);
});

// --- What is shown, and when to stop ---

const week = (days = 7, flights = 700_000, from = "2026-12-21"): Week => ({ from, days, flights });
const FULL = [week(), week(), week(), week()];

test("a route needs four flights in four weeks and one in the last seven days", () => {
  expect(weekly(FULL, [7, 7, 7, 8], 0)).toBe(8);
  expect(weekly(FULL, [1, 1, 1, 1], 6)).toBe(1);
  expect(weekly(FULL, [1, 1, 0, 1], 0)).toBe(0);
  expect(weekly(FULL, [7, 7, 7, 0], 7)).toBe(0);
});

test("a day the archive lacks doesn't take away a weekly route or shrink a daily one", () => {
  const short = [week(), week(), week(), week(6)];
  expect(weekly(short, [1, 1, 1, 0], 7)).toBe(1);
  expect(weekly(short, [7, 7, 7, 6], 0)).toBe(7);
});

test("a week is refused when most of it is missing, or it is far from usual, or an airline is unknown", () => {
  expect(problems(FULL, new Map([["QXZ", 5]]), 60)).toEqual([]);
  expect(problems([week(), week(5)], new Map(), 60)[0]).toContain("only 5 days");
  expect(problems([week(), week(), week(7, 500_000)], new Map(), 60)[0]).toContain("71%");
  expect(problems([week(), week(), week(7, 1_400_000)], new Map(), 60)[0]).toContain("200%");
  // One missing day is allowed for.
  expect(problems([week(), week(), week(6, 600_000)], new Map(), 60)).toEqual([]);
  expect(problems(FULL, new Map([["QXZ", 90]]), 60)[0]).toContain("QXZ (90 flights)");
});

test("a big airline that halves is pointed out", () => {
  expect(changes([week(), week()], [["A", "B", "UAL", [1000, 400], 0], ["A", "B", "DAL", [1000, 900], 0]])).toEqual(["UAL 1000 -> 400"]);
});

test("every code in airlines.json is in one list, and stands for an airline that is there", () => {
  for (const code of Object.keys(airlines.airlines)) expect([code, airlines.not[code], airlines.same[code]]).toEqual([code, undefined, undefined]);
  for (const [code, to] of Object.entries(airlines.same)) expect([code, !!airlines.airlines[to], airlines.not[code]]).toEqual([code, true, undefined]);
  for (const { numbers } of Object.values(airlines.freight)) if (numbers) new RegExp(numbers);
});

test("a plane lost on the way down goes to the big airport, one seen on the ground to the one it's at", () => {
  const nairobi = [{ code: "NBO", lat: -1.319, lon: 36.928, busy: 834 }, { code: "WIL", lat: -1.322, lon: 36.815, busy: 150 }];
  const { near } = finder(nairobi);
  expect(near(-1.33, 36.83, 25, [], false)).toBe("NBO");
  expect(near(-1.322, 36.814, 12, [], true)).toBe("WIL");
  expect(near(-1.33, 36.83, 25, ["WIL"], false)).toBe("WIL");
  expect(near(-3, 36.8, 25, [], false)).toBeUndefined();
});
