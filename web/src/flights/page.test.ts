import { expect, test } from "vitest";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import type { AirportSpots, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { FLIGHT_STILLS } from "../../../shared/featured.ts";
import { ringOf } from "../../../shared/geo.ts";
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { Net, type Leg } from "./net.ts";
import { airlinePage, airportPage, chipsOf, hotelCount, hotelsAt, hotelsByAirport, legWords, opened, placeWords, routePage, stillOf } from "./page.ts";
import { readFlights, writeFlights } from "./view.ts";

// The browser tests' small fixed set.
const files = packCommittedFlights("web/e2e/data")!.files;
const read = <T>(name: string) => JSON.parse(files.get(name)!) as T;
const net = new Net(read<RoutesFile>("routes.json"), read<AirportSpots>("airports.json"), read<NearFile>("near.json"));
const spot = (code: string) => net.spot(code)!;

test("an airport lists its destinations by country, its own first, and every one is on the map", () => {
  const page = airportPage(net, spot("SFO"), readFlights("?fly=SFO"));
  expect(page.groups[0]![0]).toBe("United States");
  expect(page.groups.flatMap(([, list]) => list)).toHaveLength(page.all.length);
  expect(page.scene.dots.filter((d) => !d.main)).toHaveLength(page.all.length);
  expect(page.scene.dots.filter((d) => d.main).map((d) => d.place.id)).toEqual(["SFO"]);
  expect(placeWords(page.list[0]!, "", "").name).toBe(page.list[0]!.to.label);
});

test("a hotel chain leaves only the places that have it, with how many", () => {
  const page = airportPage(net, spot("SFO"), readFlights("?fly=SFO&chain=hyatt"));
  expect(page.list.length).toBeLessThanOrEqual(page.all.length);
  expect(page.clear).toBe(true);
  for (const d of page.scene.dots) if (!d.main) expect(Number(d.note)).toBeGreaterThan(0);
  const none = airportPage(net, spot("SFO"), readFlights("?fly=SFO&chain=hyatt"), page.all.map((d) => ({ ...d, to: { ...d.to, near: d.to.near.map(() => 0) } })));
  expect([none.list, none.groups]).toEqual([[], []]);
  expect(none.title).toMatch(/^0 of .* have a Hyatt$/);
});

test("a route says who flies it, and one nobody flies offers one stop", () => {
  const direct = routePage(net, spot("SFO"), spot("TYO"), readFlights("?fly=SFO~TYO"));
  expect(direct.pairs.length).toBeGreaterThan(0);
  expect(direct.stops).toEqual([]);
  expect(legWords(net, direct.pairs[0]!.legs[0]!).right).toMatch(/a week$/);
  const pairs = [...net.airports.keys()].flatMap((a) => [...net.airports.keys()].map((b) => [spot(a), spot(b)] as const));
  const far = pairs.find(([a, b]) => a !== b && !net.between(a, b).length && net.oneStop(a, b, "").length)!;
  const page = routePage(net, ...far, readFlights(""));
  expect(page.pairs).toEqual([]);
  expect(page.scene.routes).toHaveLength(2 * new Set(page.stops.map((s) => s.hub)).size);
  expect(page.title).toMatch(/^No regular nonstop flights/);
});

test("two airports of one city are never a route, and it says why", () => {
  const page = routePage(net, spot("HND"), spot("NRT"), readFlights("?fly=HND~NRT"));
  expect(page.city).toBe("Tokyo");
  expect(page.why).toContain("planes being moved");
});

test("hotels where a route ends open what is around the airport", () => {
  const airport = { ...spot("HND").airports[0]!, near: spot("HND").airports[0]!.near.map(() => 2) };
  const near = hotelsAt({ code: "X", label: "X", airports: [airport] })!;
  expect(near.where).toBe("near Tokyo");
  expect(ringOf(near.area)).toEqual({ lat: airport.lat, lon: airport.lon, reach: 64.4, code: "HND" });
  expect(hotelsAt({ code: "X", label: "X", airports: [{ ...airport, near: airport.near.map(() => 0) }] })).toBeNull();
});

test("each airport of a city has its own hotels, of the programs picked and of all", () => {
  const at = (code: string, ...near: number[]) => ({ ...spot("HND").airports[0]!, code, label: `Tokyo ${code}`, near: spot("HND").airports[0]!.near.map((_, i) => near[i] ?? 0) });
  const [a, b, c] = [at("AAA", 5, 9, 2), at("BBB", 7, 0, 2), at("CCC")];
  const to = { code: "X", label: "Tokyo", airports: [a, b, c] };
  const [marriott, hilton, hyatt] = CHAINS.map((chain) => chain.id) as [ChainId, ChainId, ChainId];
  const all = hotelsByAirport(to, { pairs: [] }, [hyatt, marriott]);
  expect(all.map(({ code, all, match, chains }) => [code, all, match, chains])).toEqual([
    ["AAA", 16, 7, [{ id: marriott, n: 5 }, { id: hyatt, n: 2 }]], ["BBB", 9, 9, [{ id: marriott, n: 7 }, { id: hyatt, n: 2 }]], ["CCC", 0, 0, []],
  ]);
  expect(ringOf(all[1]!.area)?.code).toBe("BBB");
  expect(hotelsByAirport(to, { pairs: [] }, []).map((x) => x.match)).toEqual([16, 9, 0]);
  expect(hotelsByAirport(to, { pairs: [] }, [hilton])[1]).toMatchObject({ all: 9, match: 0, chains: [] });
  // With flights to only one of them, the others are left out.
  const leg = { to: b } as Leg;
  expect(hotelsByAirport(to, { pairs: [{ key: "", heading: "", right: "", legs: [leg] }] }, []).map((x) => x.code)).toEqual(["BBB"]);
});

test("an address says which programs a route was opened for, and only a route", () => {
  const view = readFlights("?fly=SFO~CHI&near=hyatt~marriott~nobody");
  expect([...view.near!].sort()).toEqual(["hyatt", "marriott"]);
  expect(readFlights(writeFlights(view))).toEqual(view);
  expect(writeFlights({ ...view, to: "" })).toBe("?fly=SFO");
  for (const query of ["?fly=SFO&near=hyatt", "?fly=SFO~CHI", "?fly=SFO~CHI&near=nobody"]) expect(readFlights(query)).not.toHaveProperty("near");
});

test("the hotels near an airport are counted for the program picked, and for all", () => {
  const airport = spot("HND").airports[0]!;
  const near = (...some: number[]) => ({ ...airport, near: airport.near.map((_, i) => some[i] ?? 0) });
  expect(hotelCount(near(1200, 3), "marriott")).toBe("1,200 in Marriott Bonvoy, of 1,203 hotels across 2 programs, within 40 miles of the airport.");
  expect(hotelCount(near(1200, 3), "")).toBe("1,203 hotels across 2 programs, within 40 miles of the airport.");
  expect(hotelCount(near(1), "marriott")).toBe("1 hotel, within 40 miles of the airport.");
});

test("an airline's page has its whole map, and the stills have something on them", () => {
  const page = airlinePage(net, "UAL", readFlights("?airline=UAL"));
  expect(page.list).toHaveLength(page.total);
  expect(page.scene.routes).toHaveLength(net.whole("UAL").routes.length);
  expect(stillOf(net, FLIGHT_STILLS[0]!).path).toMatch(/^M/);
});

test("the chips are the airlines with the most destinations, and always the one picked", () => {
  const { who } = airportPage(net, spot("SFO"), readFlights("?fly=SFO"));
  const { few, more } = chipsOf(who, "", 3);
  expect(few).toHaveLength(3);
  expect(more).toBe(who.length - 3);
  expect(few[0]!.places).toBe(Math.max(...who.map((w) => w.places)));
  const last = [...who].sort((a, b) => b.places - a.places).at(-1)!.airline.code;
  expect(chipsOf(who, last, 3).few.map((w) => w.airline.code)).toContain(last);
  expect(chipsOf(who, "", 99)).toMatchObject({ more: 0 });
});

test("an open route is marked among the others from there, and one with a stop has a map of its own", () => {
  const from = airportPage(net, spot("SFO"), readFlights("?fly=SFO"));
  const direct = opened(from, routePage(net, spot("SFO"), spot("TYO"), readFlights("?fly=SFO~TYO")), () => from);
  expect(direct.scene).toBe(from.scene);
  expect(direct.picked.sort()).toEqual(["HND", "NRT"]);
  // The hotel chain can hide the very place that is open.
  const none = { ...from, scene: { ...from.scene, dots: [] } };
  expect(opened(none, routePage(net, spot("SFO"), spot("TYO"), readFlights("")), () => from).scene).toBe(from.scene);
  const stop = routePage(net, spot("SFO"), spot("ATH"), readFlights(""));
  expect(opened(from, stop, () => from)).toEqual({ scene: stop.scene, picked: [] });
});
