import { expect, test } from "vitest";
import { packCommittedFlights, packFlights } from "../../../tools/site/flights.ts";
import type { RouteRow } from "../../../shared/flights.ts";
import type { AirportSpots, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { sideOf } from "../url.ts";
import { arc } from "../side/arcs.ts";
import { nearOf, Net, sharedCity } from "./net.ts";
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

/** A made-up network of one airline, for what the fixed data has none of. */
const madeUp = (routes: RouteRow[]) => {
  const plan = packFlights(
    { license: "", source: "", weeks: [{ from: "2026-12-21", days: 7, flights: 1000 }], maybe: [], routes },
    { license: "", source: "", airports: [...new Set(routes.flatMap((r) => [r[0], r[1]]))].map((code) => [code, code, code, "MX", 20, -100, 100, `K${code}`, 0]) },
    { AMX: ["Aeromexico", "AM"] }, [], [], new Map(),
  );
  const read = <T>(name: string) => JSON.parse(plan.get(name)!) as T;
  return new Net(read<RoutesFile>("routes.json"), read<AirportSpots>("airports.json"), read<NearFile>("near.json"));
};

test("an address reads back as it was written, and nonsense in one is dropped", () => {
  for (const url of ["?fly", "?fly=SFO", "?fly=SFO~TYO", "?fly=SFO&by=airline", "?airline=UAL", "?fly=SFO&airline=UAL", "?fly=SFO&chain=hyatt"]) expect(writeFlights(readFlights(url))).toBe(url);
  expect(readFlights("?fly=sfo~sfo")).toEqual({ ...START, from: "SFO" });
  expect(readFlights("?fly=../x&chain=motel6&airline=<b>")).toEqual(START);
  expect(["?fly", "?airline=UAL", "?train=paris-fr", "?rail=amtrak", "?in=maui-us-hi", ""].map(sideOf)).toEqual(["flights", "flights", "trains", "trains", "hotels", "hotels"]);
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

test("airlines are found by their full names and their regional brands", () => {
  for (const text of ["united airlines", "united air", "united express"]) expect(find(text)[0], text).toBe("United");
  expect(find("american airlines")[0]).toBe("American");
  expect(find("delta air lines")[0]).toBe("Delta");
  expect(find("southwest airlines")[0]).toBe("Southwest");
  expect(find("singapore airlines")[0]).toBe("Singapore Airlines");
});

test("an airline can lead a route, and isn't lost when a destination is added", () => {
  const go = (text: string, at = "") => writeFlights(searchFlights(net, index, text, readFlights(at))[0]!.go);
  expect(go("united sfo to tokyo")).toBe("?fly=SFO~TYO&airline=UAL");
  expect(go("united to tokyo")).toBe("?fly=TYO&airline=UAL");
  expect(go("united from tokyo")).toBe("?fly=TYO&airline=UAL");
  expect(go("united from sfo to tokyo")).toBe("?fly=SFO~TYO&airline=UAL");
  expect(go("tokyo from sfo")).toBe("?fly=SFO~TYO");
  expect(go("flights from sfo to tokyo")).toBe("?fly=SFO~TYO");
  expect(go("nonstop sfo to tokyo")).toBe("?fly=SFO~TYO");
  expect(go("united flights from sfo to tokyo")).toBe("?fly=SFO~TYO&airline=UAL");
  expect(go("from tokyo", "?fly=SFO")).toBe("?fly=TYO~SFO");
  expect(go("from tokyo", "?fly=SFO&airline=UAL")).toBe("?fly=TYO~SFO&airline=UAL");
  expect(go("from sfo", "?fly=SFO")).toBe("?fly=SFO");
  expect(go("from san francisco", "?fly=SFO")).toBe("?fly=SFO");
  expect(go("from athens", "?fly=SFO")).toBe("?fly=ATH~SFO");
  // The city and the picked airport itself, not the way from one of its other airports.
  expect(find("from new york", "?fly=JFK").slice(0, 2)).toEqual(["New York", "New York JFK"]);
  expect(go("sfo to tokyo nonstop")).toBe("?fly=SFO~TYO");
  expect(go("united flights")).toBe("?airline=UAL");
  expect(go("flights to tokyo", "?fly=SFO")).toBe("?fly=SFO~TYO");
  expect(["flights from sfo", "flights to sfo", "from sfo", "sfo from"].map((text) => go(text))).toEqual(["?fly=SFO", "?fly=SFO", "?fly=SFO", "?fly=SFO"]);
  expect(go("tokyo", "?fly=SFO&airline=UAL")).toBe("?fly=SFO~TYO&airline=UAL");
  // Lufthansa doesn't fly it, so the route is offered for everyone.
  expect(go("tokyo", "?fly=SFO&airline=DLH")).toBe("?fly=SFO~TYO");
});

// Names that once went wrong, on a made-up network where every airport flies to every other.
const TOWNS: [code: string, town: string][] = [["RDU", ""], ["BOS", "Boston"], ["PAP", "Port-au-Prince"], ["PDX", "Portland"], ["OPO", "Porto"], ["ATL", "Atlanta"], ["CMH", "Columbus"], ["CSG", "Columbus"], ["SFO", ""], ["LAX", ""], ["AVP", "Wilkes-Barre"], ["BEJ", "Tanjung Redeb - Borneo Island"]];
const made = packFlights(
  { license: "", source: "", maybe: [], weeks: ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"].map((from) => ({ from, days: 7, flights: 1000 })), routes: TOWNS.flatMap(([a]) => TOWNS.flatMap(([b]): RouteRow[] => (a === b ? [] : [[a, b, "UAL", [7, 7, 7, 7], 0], [a, b, "CUA", [1, 1, 1, 1], 0]]))) },
  { license: "", source: "", airports: TOWNS.map(([code, town], i) => [code, town, town, "US", 30, -120 + i, 100, `K${code}`, 0]) },
  { UAL: ["United", "UA"], CUA: ["China United Airlines", "KN"] }, [], [], new Map(),
);
const part = <T>(name: string) => JSON.parse(made.get(name)!) as T;
const small = new Net(part<RoutesFile>("routes.json"), part<AirportSpots>("airports.json"), part<NearFile>("near.json"));
const smallIndex = buildFlightIndex(small);
const search = (text: string) => searchFlights(small, smallIndex, text, START);

test("every airport is found by the name the site gives it", () => {
  for (const { code, label } of small.airports.values()) expect([label, search(label).some((hit) => hit.go.from === code && !hit.go.to)]).toEqual([label, true]);
  expect(small.airports.get("CSG")!.label).toBe("Columbus, Georgia");
});

test("hyphens in names don't break a search, and same-named towns are all offered", () => {
  const top = (text: string) => writeFlights(search(text)[0]!.go);
  expect(top("raleigh-durham to boston")).toBe("?fly=RDU~BOS");
  expect(top("raleigh-durham-boston")).toBe("?fly=RDU~BOS");
  expect(top("port-au-prince")).toBe("?fly=PAP");
  expect(top("sfo-lax")).toBe("?fly=SFO~LAX");
  expect(top("sfo - lax")).toBe("?fly=SFO~LAX");
  expect(top("united airlines")).toBe("?airline=UAL");
  expect(search("atlanta to columbus").map((hit) => hit.go.to)).toEqual(expect.arrayContaining(["CMH", "CSG"]));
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

test("a way that was hardly tracked shows without a count", () => {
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

test("a route flown one way only is on the airline's map once, and has no way back", () => {
  const oneWay = madeUp([["MTY", "ICN", "AMX", [7], 0], ["ICN", "MEX", "AMX", [7], 0]]);
  const { airports, routes } = oneWay.whole("AMX");
  expect(routes.map((r) => `${r.from.code}-${r.to.code}`).sort()).toEqual(["ICN-MEX", "MTY-ICN"]);
  expect(airports.map((a) => [a.airport.code, a.places]).sort()).toEqual([["ICN", 1], ["MEX", 0], ["MTY", 1]]);
  expect(oneWay.between(oneWay.spot("ICN")!, oneWay.spot("MTY")!)).toEqual([]);
  // What picking an airport on its map goes by.
  expect(["MTY", "ICN", "MEX"].map((code) => oneWay.leaves("AMX", code))).toEqual([true, true, false]);
});

test("two airports of one city have no flights between them, nor a way round through another", () => {
  expect(net.between(spot("HND"), spot("NRT"))).toEqual([]);
  const hop = madeUp([["HND", "KIX", "AMX", [7], 0], ["KIX", "HND", "AMX", [7], 0], ["NRT", "KIX", "AMX", [7], 0], ["KIX", "NRT", "AMX", [7], 0]]);
  expect(hop.destinations(hop.spot("KIX")!).length).toBe(2);
  expect(hop.oneStop(hop.spot("HND")!, hop.spot("NRT")!)).toEqual([]);
  expect([sharedCity(spot("HND"), spot("NRT")), sharedCity(spot("SFO"), spot("ATH")), sharedCity(spot("HND"), spot("SFO"))]).toEqual(["Tokyo", undefined, undefined]);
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
