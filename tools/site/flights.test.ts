import { expect, test } from "vitest";
import type { Hotel } from "../../shared/data.ts";
import type { AirportsFile, FlightsFile, Week } from "../../shared/flights.ts";
import type { AirportSpots, FiltersFile, NearFile, RoutesFile } from "../../shared/packed.ts";
import { named } from "../../shared/airports.ts";
import { packCommittedFlights, packFlights } from "./flights.ts";

const week = (from: string): Week => ({ from, days: 7, flights: 1000 });
const flights: FlightsFile = {
  license: "", source: "", maybe: [], weeks: ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"].map(week),
  routes: [["AAA", "BBB", "UAL", [7, 7, 7, 6], 0], ["BBB", "AAA", "UAL", [1, 1, 0, 1], 2], ["AAA", "CCC", "UAL", [7, 7, 7, 0], 9], ["AAA", "CCC", "ZZZ", [7, 7, 7, 7], 0]],
};
const airports: AirportsFile = { license: "", source: "", airports: [["AAA", "Alpha", "Alpha Airport", "US", 40, -100, 24, "KAAA", 0], ["BBB", "Beta", "Beta Airport", "US", 45, -90, 10, "KBBB", 0], ["CCC", "Gamma", "Gamma Airport", "US", 30, -90, 0, "KCCC", 0]] };
const hotel = (id: string, lat: number, lon: number): Hotel => ({ id, chain: "hyatt", brand: "Andaz", name: id, street: "", city: "", region: "", country: "US", lat, lon, web: "", seen: "2026-12-12", src: "atp" });

const files = packFlights(flights, airports, { UAL: ["United", "UA"] }, [hotel("hyatt:near", 45.3, -90), hotel("hyatt:far", 46, -90)]);
const read = <T>(name: string) => JSON.parse(files.get(name)!) as T;

test("only routes flown often and lately, by airlines in the list, are packed", () => {
  const { codes, airlines, routes, week } = read<RoutesFile>("routes.json");
  expect(codes).toEqual(["AAA", "BBB"]);
  expect(airlines).toEqual([["UAL", "United", "UA"]]);
  expect(routes).toEqual([[[0, 1, 6, 0]], [[0, 0, 1, 2]]]);
  expect(week).toEqual(["2026-12-21", "2026-12-27", 7]);
});

test("each airport says how much of its flying was tracked, unless it has too little to tell", () => {
  const { airports } = read<AirportSpots>("airports.json");
  expect(airports.map((a) => [a[0], a[6]])).toEqual([["AAA", 25], ["BBB", -1]]);
});

test("each route's time is in the same place as the route, 0 when it isn't known", () => {
  const timed: FlightsFile = { ...flights, routes: flights.routes.map((r, i): FlightsFile["routes"][number] => (i ? r : ["AAA", "BBB", "UAL", [7, 7, 7, 6], 0, [0, 0, 0, [95, 6]]])) };
  const packed = packFlights(timed, airports, { UAL: ["United", "UA"] }, [], { ONEWORLD: ["AAL"] });
  expect(JSON.parse(packed.get("filters.json")!)).toMatchObject({ minutes: [[[95]], [[0]]], alliances: { ONEWORLD: ["AAL"] } });
  expect(packed.get("routes.json")).toBe(files.get("routes.json"));
});

test("hotels within 40 miles are counted by chain, and no others", () => {
  expect(read<NearFile>("near.json")).toEqual({ BBB: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0] });
});

test("40 miles is in and 40.1 is out", () => {
  // Due north of Beta, where a mile is 1.609344 of the 111.195 km in a degree.
  const at = (miles: number) => hotel(`hyatt:${miles}`, 45 + (miles * 1.609344) / 111.195, -90);
  const counted = (miles: number) => (JSON.parse(packFlights(flights, airports, { UAL: ["United", "UA"] }, [at(miles)]).get("near.json")!) as NearFile)["BBB"]?.[2] ?? 0;
  expect([39.9, 40, 40.1].map(counted)).toEqual([1, 1, 0]);
});

test("the files keep the credit their licences ask for", () => {
  expect(read<RoutesFile>("routes.json").source).toContain("Contains information from adsb.lol, which is made available under the ODbL");
  expect(read<AirportSpots>("airports.json").source).toContain("WhatFliesWhere");
});

test("missing or broken flight data builds the site without flights", () => {
  expect(packCommittedFlights("shared")).toBeNull();
});

test("airports are called what people call them", () => {
  expect(["HND", "EWR", "DFW", "DAL", "KUL", "DPS", "XYZ"].map((code) => named(code, "Town").label)).toEqual(["Tokyo Haneda", "Newark", "Dallas", "Dallas Love Field", "Kuala Lumpur", "Bali", "Town"]);
  expect(named("NRT", "Narita").city).toBe("Tokyo");
});
