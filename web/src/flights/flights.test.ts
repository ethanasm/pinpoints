import { expect, test } from "vitest";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import type { AirportSpots, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { isFlights } from "../url.ts";
import { arc } from "./arcs.ts";
import { nearOf, Net } from "./net.ts";
import { buildFlightIndex, searchFlights } from "./search.ts";
import { readFlights, START, writeFlights } from "./view.ts";
import { age, aWeek, gap, holiday, names, rounded, span } from "./words.ts";

// The browser tests' small fixed set: 16 airports, 12 airlines.
const files = packCommittedFlights("web/e2e/data")!.files;
const read = <T>(name: string) => JSON.parse(files.get(name)!) as T;
const net = new Net(read<RoutesFile>("routes.json"), read<AirportSpots>("airports.json"), read<NearFile>("near.json"));
const index = buildFlightIndex(net);
const find = (text: string, at = "") => searchFlights(net, index, text, readFlights(at)).map((hit) => hit.title);
const spot = (code: string) => net.spot(code)!;

test("an address reads back as it was written, and nonsense in one is dropped", () => {
  for (const url of ["?fly", "?fly=SFO", "?fly=SFO~TYO", "?fly=SFO&by=airline", "?airline=UAL", "?fly=SFO&airline=UAL", "?fly=SFO&chain=hyatt"]) expect(writeFlights(readFlights(url))).toBe(url);
  expect(readFlights("?fly=sfo~sfo")).toEqual({ ...START, from: "SFO" });
  expect(readFlights("?fly=../x&chain=motel6&airline=<b>")).toEqual(START);
  expect([isFlights("?fly"), isFlights("?airline=UAL"), isFlights("?in=maui-us-hi"), isFlights("")]).toEqual([true, true, false, false]);
});

test("the one box takes an airline, an airport and a route", () => {
  expect(find("united")[0]).toBe("United");
  expect(find("sfo")[0]).toBe("San Francisco");
  expect(find("hawaiian")[0]).toBe("Alaska");
  for (const text of ["sfo to tokyo", "SFO-TYO", "from san francisco to tokyo", "sfo tokyo", "sfo → tok", "san francisco tokyo"]) expect(find(text)[0], text).toBe("San Francisco to Tokyo");
  expect(find("sfo to nrt")).toEqual(["San Francisco to Tokyo Narita"]);
  expect(find("united sfo")[0]).toBe("United from San Francisco");
  expect(find("zzzz")).toEqual([]);
  expect(find("  ")).toEqual([]);
});

test("what's picked already changes what the text most likely means", () => {
  expect(find("tokyo", "?fly=SFO")[0]).toBe("San Francisco to Tokyo");
  expect(find("to ath", "?fly=SFO")[0]).toBe("San Francisco to Athens");
  expect(find("delta", "?fly=SFO")[0]).toBe("Delta from San Francisco");
  expect(find("chicago", "?airline=UAL")[0]).toBe("United from Chicago O'Hare");
  // Half a word on the way to "Tokyo" once sent this round for ever.
  expect(find("to", "?fly=SFO").length).toBeGreaterThan(0);
});

test("a city's airports are searched together, without flights between them", () => {
  const tokyo = spot("TYO");
  expect(tokyo.airports.map((a) => a.code)).toEqual(["HND", "NRT"]);
  expect(net.legs(tokyo).some((leg) => leg.to.city === "Tokyo")).toBe(false);
  const pairs = net.between(spot("SFO"), tokyo);
  expect(pairs.map((p) => p.to.code).sort()).toEqual(["HND", "NRT"]);
  expect(pairs.find((p) => p.to.code === "NRT")!.legs.map((l) => l.airline.name).sort()).toEqual(["ANA", "Japan Airlines", "United", "ZIPAIR"]);
});

test("a route tracked only one way shows both ways, without a count", () => {
  const [back] = net.between(spot("LOS"), spot("LHR"));
  expect(back!.legs.every((leg) => leg.n === 0)).toBe(true);
  expect(net.between(spot("LHR"), spot("LOS"))[0]!.n).toBeGreaterThan(0);
  expect(aWeek(0)).toBe("");
});

test("one stop is on one airline, both legs flown, and not far out of the way", () => {
  const stops = net.oneStop(spot("SFO"), spot("ATH"));
  expect(stops.map((s) => `${s.airline.name} ${s.hub.code}`)).toContain("Lufthansa FRA");
  expect(stops.every((s) => s.first > 0 && s.then > 0 && !["SIN", "HND", "LOS"].includes(s.hub.code))).toBe(true);
});

test("an airline's map counts each route once", () => {
  const { airports, routes } = net.whole("UAL");
  expect(new Set(routes.map((r) => [r.from.code, r.to.code].sort().join())).size).toBe(routes.length);
  expect(airports.reduce((n, a) => n + a.places, 0)).toBe(routes.length * 2);
});

test("airports know their hotels and the place to open for them", () => {
  const cabo = net.airports.get("SJD")!;
  expect([cabo.label, cabo.place]).toEqual(["Los Cabos", "los-cabos-mx-bcs"]);
  expect(nearOf(cabo, "")).toBeGreaterThan(20);
  expect(nearOf(net.airports.get("LOS")!, "hyatt")).toBe(0);
});

test("counts, dates and names read the way people say them", () => {
  expect([rounded(7), rounded(27), rounded(123), rounded(1895)]).toEqual([7, 25, 120, 1900]);
  expect(span("2026-12-21", "2026-12-27")).toBe("Dec 21 to 27, 2026");
  expect(span("2026-11-30", "2026-12-06")).toBe("Nov 30 to Dec 6, 2026");
  expect(span("2026-12-28", "2027-01-03")).toBe("Dec 28, 2026 to Jan 3, 2027");
  expect([holiday({ from: "2026-12-21", to: "2026-12-27" }), holiday({ from: "2026-12-28", to: "2027-01-03" }), holiday({ from: "2026-12-14", to: "2026-12-20" })]).toEqual([true, true, false]);
  const now = Date.parse("2027-01-05");
  expect([age("2026-12-27", now), age("2026-12-20", now), age("2026-11-20", now)]).toEqual(["", "old", "gone"]);
  expect(names(net.between(spot("SFO"), spot("NRT"))[0]!.legs)).toMatch(/^\S.* and 2 more$/);
});

test("an airport where tracking misses flights says so", () => {
  const at = (share: number) => gap([{ ...net.airports.get("LOS")!, share }])?.title;
  expect([at(30), at(65), at(90), at(-1)]).toEqual(["Most flights at Lagos are missing", "Some flights at Lagos are missing", undefined, undefined]);
});

test("a curve runs on past the date line instead of jumping back across the map", () => {
  const way = arc({ lat: 37.6, lon: -122.4 }, { lat: 35.8, lon: 140.4 });
  expect(way.every(([lon], i) => !i || Math.abs(lon - way[i - 1]![0]) < 30)).toBe(true);
  expect(way.at(-1)![0]).toBeCloseTo(140.4 - 360, 1);
  expect(Math.max(...way.map(([, lat]) => lat))).toBeGreaterThan(45);
});
