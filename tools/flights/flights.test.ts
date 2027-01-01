import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { minutesOf, routesShown, type AirportsFile, type FlightsFile, type RouteRow, type Week } from "../../shared/flights.ts";
import { findDay, places, untar } from "./archive.ts";
import { findEnds, type Airport, type Pair, finder } from "./ends.ts";
import { changes, problems, wholeDay } from "./gates.ts";
import { cut, fromLine, legsOf, toLine, type Leg } from "./legs.ts";
import { fields, Sales } from "./sold.ts";
import { cityOf } from "./sources.ts";
import { freighters, tally, type Airlines } from "./tally.ts";
import { better, dayIn, daysHeld, daysOf, lastWeeks, moveTo } from "./weeks.ts";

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

test("a landing heard long after the flight should have ended isn't its landing", () => {
  // Melbourne to Delhi, lost on the way, then heard the next evening on the ground in Dubai.
  const lost = fly(0, 20, 0, 120, "AIC311").map((p, i): Point => (i === 0 ? p : point(i * 5, 40, i, 35000, "AIC311")));
  expect(cut([...lost, point(1200, 40, 40, "ground")])[0]).toMatchObject({ ground1: false, t1: 7200 });
  // Lost far from the coast and heard again at the gate in good time.
  expect(cut([...lost, point(280, 40, 40, "ground")])[0]).toMatchObject({ ground1: true, lon1: 40 });
  // Heard with its next flight number, an hour and a half later.
  expect(cut([...lost, point(215, 40, 40, "ground", "AIC920")])[0]).toMatchObject({ ground1: false });
});

test("a new flight number after a silence is a new flight, even with no landing seen", () => {
  // Out of range over the hub for two hours, during which it landed and left with another number.
  const legs = cut([...fly(0, 20, 0, 120, "CMP701"), ...fly(38, 60, 240, 120, "CMP702").map((p, i): Point => (i === 0 ? point(240, 40, 38, 35000) : p))]);
  expect(legs.map((l) => [...l.calls.keys()])).toEqual([["CMP701"], ["CMP702"]]);
  expect(legs[1]!.lon0).toBe(38);
});

test("a flight is timed in the air, however long it was quiet on the ground", () => {
  // Last heard at the gate ten minutes before takeoff, and next heard on the ground 40 minutes after landing.
  const [hop] = cut([point(0, 40, 0, "ground"), ...fly(0, 10, 10, 60, "AAL1"), point(110, 40, 10, "ground")]);
  expect([hop!.t0, hop!.up, hop!.down, hop!.t1].map((t) => t / 60)).toEqual([0, 10, 70, 110]);
  // A flight that starts at a silence starts in the air there.
  const legs = cut([...fly(0, 20, 0, 120, "CMP701"), ...fly(38, 60, 240, 120, "CMP702").map((p, i): Point => (i === 0 ? point(240, 40, 38, 35000) : p))]);
  expect(legs[1]!.up).toBe(240 * 60);
});

test("a flight lost on the way has no time, even if it was heard at the gate", () => {
  // Almaty to Moscow, where positions are jammed: three minutes in the air, then on the ground hours later.
  const lost = { ...leg("UAL1", SFO, JFK, 0, 5), ground1: true, alt1: 0, down: 180 };
  expect(findEnds([lost], PORTS, new Map())[0]).toMatchObject({ how: "seen", at: 0 });
  expect(findEnds([lost], PORTS, new Map())[0]!.minutes).toBeUndefined();
  expect(findEnds([{ ...lost, down: 5 * 3600 - 300 }], PORTS, new Map())[0]!.minutes).toBe(295);
});

test("military aircraft and private callsigns are left out, and a flight survives being written down", () => {
  const plane = (callsign: string, dbFlags = 0) => gzipSync(JSON.stringify({ icao: "abc123", r: "N1", t: "B738", dbFlags, timestamp: 1000, trace: fly(0, 10, 0, 60, callsign) }));
  expect(legsOf(plane("N123AB"))).toEqual([]);
  expect(legsOf(plane("AAL1", 1))).toEqual([]);
  const [leg] = legsOf(plane("AAL1"));
  expect(leg).toMatchObject({ callsign: "AAL1", t0: 1000, reg: "N1" });
  expect(fromLine(toLine(leg!))).toEqual(leg);
  expect(() => fromLine(toLine(leg!).split(",").slice(0, 15).join())).toThrow("older version");
});

// --- Finding the ends ---

const PORTS: Airport[] = [{ code: "SFO", lat: 37.62, lon: -122.38 }, { code: "JFK", lat: 40.64, lon: -73.78 }, { code: "LHR", lat: 51.47, lon: -0.45 }];
const leg = (callsign: string, from: [number, number, number], to: [number, number, number], t0: number, hours: number, hex = "a"): Leg => ({ hex, reg: "", type: "B738", callsign, t0, lat0: from[0], lon0: from[1], alt0: from[2], ground0: false, t1: t0 + hours * 3600, lat1: to[0], lon1: to[1], alt1: to[2], ground1: false, top: 36000, up: t0, down: t0 + hours * 3600 });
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

test("a flight has a time when both its ends were seen, across midnight too", () => {
  const [whole] = findEnds([leg("BAW1", JFK, [48, -40, 37000], 0, 3), leg("BAW1", [50, -20, 37000], [51.5, -0.6, 1000], 3 * 3600 + 5400, 2)], PORTS, new Map());
  expect(whole!.minutes).toBe(390);
  const part = findEnds([leg("UAL1", SFO, JFK, 0, 5), leg("UAL1", SFO, HIGH, 90_000, 3, "b")], PORTS, new Map());
  expect(part.map((f) => [f.how, f.minutes])).toEqual([["seen", 300], ["callsign", undefined]]);
});

test("a flight that took far too long for its distance is no proof of a route", () => {
  expect(findEnds([leg("AIC311", SFO, JFK, 0, 21)], PORTS, new Map())).toEqual([]);
});

test("low means above the airport, not above the sea", () => {
  const high: Airport[] = [{ code: "BOG", lat: 4.7016, lon: -74.1469, feet: 8361 }, { code: "MDE", lat: 6.1645, lon: -75.4231, feet: 6955 }];
  const hop = leg("AVA9314", [4.73, -74.2, 11_500], [6.2, -75.4, 9800], 0, 0.6);
  expect(findEnds([hop], high, new Map())).toMatchObject([{ from: "BOG", to: "MDE", how: "seen" }]);
  expect(findEnds([hop], high.map(({ feet: _, ...a }) => a), new Map())).toEqual([]);
});

test("a plane passing over a small airport isn't landing there when the list has it going further", () => {
  // Tokyo to Tottori, last seen at 6,500 feet over Tajima.
  const japan: Airport[] = [{ code: "HND", lat: 35.5523, lon: 139.78 }, { code: "TJH", lat: 35.5128, lon: 134.787, feet: 584 }, { code: "TTJ", lat: 35.5301, lon: 134.167, feet: 65 }];
  const [far, landed] = [leg("ANA299", [35.55, 139.8, 1500], [35.5, 134.8, 6500], 0, 1), leg("ANA299", [35.55, 139.8, 1500], [35.51, 134.79, 900], 0, 1)];
  const list = new Map<string, Pair[]>([["ANA299", [["HND", "TTJ"]]]]);
  expect(findEnds([far], japan, list)).toMatchObject([{ to: "TTJ", how: "list" }]);
  expect(findEnds([landed], japan, list)).toMatchObject([{ to: "TJH", how: "seen" }]);
  // Out of Phuket at 6,500 feet. The list is out of date, and Kuala Lumpur is 600 km off.
  const gulf: Airport[] = [{ code: "HKT", lat: 8.113, lon: 98.317 }, { code: "KUL", lat: 2.746, lon: 101.71 }, { code: "AUH", lat: 24.433, lon: 54.651 }];
  expect(findEnds([leg("ETD413", [8.15, 98.2, 6500], [24.4, 54.7, 500], 0, 6.5)], gulf, new Map([["ETD413", [["KUL", "AUH"]]]]))).toMatchObject([{ from: "HKT", how: "seen" }]);
  expect(findEnds([far], japan, new Map())).toMatchObject([{ to: "TJH", how: "seen" }]);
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

test("a week isn't whole without the day on either side of it", () => {
  const without = (...gone: string[]) => daysHeld("2026-12-21", (day) => !gone.includes(day));
  expect(without()).toEqual({ days: 7, short: false });
  expect(without("2026-12-28")).toEqual({ days: 7, short: true });
  expect(without("2026-12-20")).toEqual({ days: 7, short: true });
  expect(without("2026-12-23")).toEqual({ days: 6, short: false });
});

test("a route's weeks move up by one, and a row from before flights were timed has no times", () => {
  const [old, now] = [lastWeeks("2026-12-29"), lastWeeks("2027-01-05")];
  expect(moveTo(old, now, [1, 2, 3, 4], 0)).toEqual([2, 3, 4, 0]);
  expect(moveTo(old, now, [0, [300, 2], [301, 7], [302, 7]], 0)).toEqual([[300, 2], [301, 7], [302, 7], 0]);
  expect(moveTo(old, now, undefined, 0)).toEqual([0, 0, 0, 0]);
  // One read again is left for the new numbers.
  expect(moveTo(["", ...old.slice(1)], old, [1, 2, 3, 4], 0)).toEqual([0, 2, 3, 4]);
});

test("a week is never replaced by one with more missing", () => {
  const [whole, short, six] = [{ days: 7 }, { days: 7, short: true }, { days: 6 }];
  expect(better(six, undefined, false)).toBe(true);
  expect([better(whole, whole, false), better(whole, short, false), better(short, short, false), better(whole, six, false)]).toEqual([false, true, false, true]);
  // Reading all weeks again replaces equals, and still not a better one.
  expect([better(whole, whole, true), better(short, short, true), better(short, whole, true), better(six, whole, true)]).toEqual([true, true, false, false]);
});

test("a day with hours missing isn't a whole day, and a quiet one is", () => {
  const start = Date.parse("2026-12-18") / 1000;
  const flights = (perHour: (hour: number) => number) => Array.from({ length: 24 }, (_, h) => Array.from({ length: perHour(h) }, () => ({ t0: start + h * 3600, t1: start + (h + 1) * 3600 }))).flat();
  expect(wholeDay("2026-12-18", flights((h) => (h < 6 ? 75 : 100)))).toBe(true);
  expect(wholeDay("2026-12-18", flights((h) => (h === 23 ? 28 : 100)))).toBe(false);
  expect(wholeDay("2026-12-18", [])).toBe(false);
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

test("an Airbus A300 is freight only for airlines that have it as a freighter", () => {
  expect([...count([flight("IRB1", "THR", "MHD", { type: "A306" })]).routes.keys()]).toEqual(["THR-MHD IRB"]);
});

test("a regional flight nobody is known to sell is left out, not shown under the regional airline", () => {
  const { routes, unsold, unknown } = count([flight("SKW1", "ORD", "MKE")]);
  expect([routes.size, unsold, unknown.size]).toEqual([0, 1, 0]);
});

test("a route seen only in the public list needs its way back seen too", () => {
  const list = new Map<string, Pair[]>([["UAL1", [["SFO", "SIN"]]], ["UAL3", [["SFO", "MNL"]]]]);
  const { proven } = count([flight("UAL1", "SFO", "SIN", { how: "list" }), flight("UAL2", "SIN", "SFO"), flight("UAL3", "SFO", "MNL", { how: "list" })], list);
  expect([...proven].sort()).toEqual(["SFO-SIN UAL", "SIN-SFO UAL"]);
  // The aircraft turned up at the other end three times, and the way back was seen.
  const next = ["A", "B", "C"].map((n) => flight(`UAL5${n}`, "OGG", "LAS", { how: "aircraft" }));
  expect(count([...next, flight("UAL6", "LAS", "OGG")]).proven.has("OGG-LAS UAL")).toBe(true);
  expect(count([...next.slice(1), flight("UAL6", "LAS", "OGG")]).proven.has("OGG-LAS UAL")).toBe(false);
  expect(count(next).proven.size).toBe(0);
  // With no receiver near an airport, neither way is ever seen at both ends.
  const unheard = new Map<string, Pair[]>([["AAL915", [["MIA", "BOG"]]], ["AAL916", [["BOG", "MIA"]]], ["AAL7", [["MIA", "CLO"]]]]);
  const both = count([flight("AAL915", "MIA", "BOG", { how: "list" }), flight("AAL916", "BOG", "MIA", { how: "list" }), flight("AAL7", "MIA", "CLO", { how: "list" })], unheard);
  expect([...both.proven].sort()).toEqual(["BOG-MIA AAL", "MIA-BOG AAL"]);
});

test("only an airline's own flights on a route time it", () => {
  const { minutes } = count([flight("UAL1", "SFO", "NRT", { minutes: 640 }), flight("UAL3", "SFO", "NRT", { minutes: 655 }), flight("UAL5", "SFO", "NRT", { how: "list" }), flight("ANA7", "SFO", "NRT", { minutes: 630 })]);
  expect([...minutes]).toEqual([["SFO-NRT UAL", [640, 655]], ["SFO-NRT ANA", [630]]]);
});

test("an airline nobody has classed is reported, and a private jet isn't", () => {
  const { unknown, routes } = count([flight("QXZ1", "SFO", "LAX"), flight("QXY1", "SFO", "LAX", { type: "GLF5" })]);
  expect([...unknown]).toEqual([["QXZ", 1]]);
  expect(routes.size).toBe(0);
});

// --- What is shown, and when to stop ---

const week = (days = 7, flights = 700_000, from = "2026-12-21"): Week => ({ from, days, flights });
const FULL = [week(), week(), week(), week()];

/** What is shown of United between Portland and Redmond, from its flights there and back. */
const shown = (weeks: Week[], there: number[], back: number[] = [], quiet = [0, 0], maybe = false) => {
  const way: RouteRow[] = back.length ? [["RDM", "PDX", "UAL", back, quiet[1]!]] : [];
  return routesShown({ weeks, routes: [["PDX", "RDM", "UAL", there, quiet[0]!], ...(maybe ? [] : way)], maybe: maybe ? way : [] }).map((r) => `${r.from}-${r.to} ${r.n}`);
};

test("a route was tracked both ways, six times in four weeks and once in the last seven days", () => {
  expect(shown(FULL, [7, 7, 7, 8], [7, 7, 7, 7])).toEqual(["PDX-RDM 8", "RDM-PDX 7"]);
  // Once a week, and with one missed each way.
  expect(shown(FULL, [1, 1, 1, 1], [1, 1, 1, 1], [6, 6])).toEqual(["PDX-RDM 1", "RDM-PDX 1"]);
  expect(shown(FULL, [1, 1, 0, 1], [1, 0, 1, 1])).toEqual(["PDX-RDM 1", "RDM-PDX 1"]);
  expect(shown(FULL, [1, 1, 0, 1], [1, 0, 0, 1])).toEqual([]);
  // The last one there was missed, but not the one back.
  expect(shown(FULL, [1, 1, 1, 0], [1, 1, 1, 1], [8, 1])).toEqual(["PDX-RDM 1", "RDM-PDX 1"]);
  expect(shown(FULL, [7, 7, 7, 0], [7, 7, 7, 0], [7, 8])).toEqual([]);
});

test("flights one way and none back aren't a route, unless it flies most days", () => {
  // United at Redmond, Dec 20 and 21, 2026: fog sent planes to Portland, and they hopped over later.
  expect(shown(FULL, [0, 0, 2, 1], [], [6])).toEqual([]);
  expect(shown(FULL, [3, 4, 4, 4])).toEqual([]);
  // Aeromexico really does fly Seoul to Mexico City and not back. Nothing is made up for the other way.
  expect(shown(FULL, [5, 7, 7, 7])).toEqual(["PDX-RDM 7"]);
  // Another airline's flights back don't count.
  expect(routesShown({ weeks: FULL, routes: [["PDX", "RDM", "UAL", [2, 2, 2, 2], 0], ["RDM", "PDX", "ASA", [2, 2, 2, 2], 0]] })).toEqual([]);
  // One way not yet known to be real is enough with the other. Two aren't.
  expect(shown(FULL, [2, 2, 2, 2], [0, 1, 0, 0], [0, 16], true)).toEqual(["RDM-PDX 1", "PDX-RDM 2"]);
  expect(routesShown({ weeks: FULL, routes: [], maybe: [["PDX", "RDM", "UAL", [7, 7, 7, 7], 0], ["RDM", "PDX", "UAL", [7, 7, 7, 7], 0]] })).toEqual([]);
});

test("a route's time is the middle one of its flights, and needs three of them", () => {
  const minutes = (times?: RouteRow[5], n = 7) => minutesOf(["SFO", "JFK", "UAL", [n, n, n, n], 0, times]);
  expect(minutes([[300, 7], [310, 6], [320, 7], [306, 7]])).toBe(306);
  // A week with one flight that circled for an hour doesn't move it.
  expect(minutes([[300, 7], [360, 1], 0, [302, 5]])).toBe(300);
  expect(minutes([0, 0, 0, [300, 2]], 2)).toBeUndefined();
  expect(minutes([[300, 1], [420, 1], 0, [301, 1]], 1)).toBe(301);
  // Maui to Phoenix on Southwest, December 2026: 3 of 21 seen whole, and those had a stop nobody saw.
  expect(minutes([0, 0, [497, 1], [520, 4]])).toBeUndefined();
  expect(minutes([0, 0, [310, 2], [312, 4]])).toBe(312);
  // Data from before flights were timed.
  expect(minutes()).toBeUndefined();
});

test("planes moved between two airports of one city aren't a route", () => {
  const both = (a: string, b: string): RouteRow[] => [[a, b, "UAL", [7, 7, 7, 7], 0], [b, a, "UAL", [7, 7, 7, 7], 0]];
  expect(routesShown({ weeks: FULL, routes: [...both("ORD", "MDW"), ...both("LAX", "BUR"), ...both("ORD", "MKE")] }).map((r) => `${r.from}-${r.to}`)).toEqual(["ORD-MKE", "MKE-ORD"]);
});

test("a day the archive lacks doesn't take away a weekly route or shrink a daily one", () => {
  const short = [week(), week(), week(), week(6)];
  expect(shown(short, [1, 1, 1, 0], [1, 1, 1, 0], [7, 7])).toEqual(["PDX-RDM 1", "RDM-PDX 1"]);
  expect(shown(short, [7, 7, 7, 6], [7, 7, 7, 6])).toEqual(["PDX-RDM 7", "RDM-PDX 7"]);
  // Once a week, on the day that's missing, and one more missed. With all four weeks seen in part, five isn't enough.
  const dark = [week(), week(), week(6), week()];
  expect(shown(dark, [1, 1, 0, 1], [1, 1, 0, 0])).toEqual(["PDX-RDM 1", "RDM-PDX 1"]);
  expect(shown(dark, [1, 1, 1, 0], [1, 0, 0, 1])).toEqual([]);
  expect(shown([week(), week(0)], [7, 0], [7, 0])).toEqual([]);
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

test("each airline is in one alliance at most, and each alliance has all its members", () => {
  const { STAR_ALLIANCE, ONEWORLD, SKYTEAM } = airlines.alliances;
  const all = [STAR_ALLIANCE, ONEWORLD, SKYTEAM].flat();
  expect(new Set(all).size).toBe(all.length);
  expect(all.filter((code) => !airlines.airlines[code])).toEqual([]);
  // What they say themselves: 26 less Asiana, which left on December 17, 2026. SkyTeam's 18, and Shanghai Airlines, which is in it through China Eastern.
  expect([STAR_ALLIANCE.length, ONEWORLD.length, SKYTEAM.length]).toEqual([25, 16, 19]);
});

test("a plane lost on the way down goes to the big airport, one seen on the ground to the one it's at", () => {
  const nairobi = [{ code: "NBO", lat: -1.319, lon: 36.928, busy: 834 }, { code: "WIL", lat: -1.322, lon: 36.815, busy: 150 }];
  const { near } = finder(nairobi);
  expect(near(-1.33, 36.83, 6500, false, [])).toBe("NBO");
  expect(near(-1.322, 36.814, 0, true, [])).toBe("WIL");
  expect(near(-1.33, 36.83, 6500, false, ["WIL"])).toBe("WIL");
  expect(near(-3, 36.8, 6500, false, [])).toBeUndefined();
});

// --- The data as it stands. The weekly job runs these on what it has just built. ---

const data = <T>(name: string) => JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8")) as T;

test("the built data has routes that are always flown, none that never are, and nowhere unknown", () => {
  const { weeks, routes, maybe } = data<FlightsFile>("flights.json");
  const airports = new Set(data<AirportsFile>("airports.json").airports.map((a) => a[0]));
  const shows = new Set(routesShown({ weeks, routes, maybe }).map((r) => `${r.from} ${r.to} ${r.airline}`));
  for (const route of ["SFO NRT UAL", "LHR JFK BAW", "JFK LAX DAL", "SIN LHR SIA", "BOG MDE AVA", "SYD MEL QFA"]) expect([route, shows.has(route)]).toEqual([route, true]);
  for (const route of ["ICN ANC KAL", "MEL DXB AIC", "TPE ANC EVA"]) expect([route, shows.has(route)]).toEqual([route, false]);
  // Time in the air, in any season.
  const took = new Map(routes.map((r) => [`${r[0]} ${r[1]} ${r[2]}`, minutesOf(r) ?? 0]));
  for (const [route, least, most] of [["JFK LAX DAL", 290, 370], ["LAX JFK DAL", 250, 320], ["SIN LHR SIA", 760, 870], ["BOS DEN UAL", 215, 275], ["SYD MEL QFA", 55, 85]] as const) expect([route, took.get(route)! > least && took.get(route)! < most]).toEqual([route, true]);
  expect([...routes, ...maybe].filter(([from, to, , counts]) => !airports.has(from) || !airports.has(to) || counts.length !== weeks.length)).toEqual([]);
});
