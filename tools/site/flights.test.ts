import { expect, test } from "vitest";
import type { Hotel, Region } from "../../shared/data.ts";
import type { AirportsFile, FlightsFile, Week } from "../../shared/flights.ts";
import type { AirportSpots, NearFile, RoutesFile } from "../../shared/packed.ts";
import { named } from "../../shared/airports.ts";
import { packCommittedFlights, packFlights } from "./flights.ts";

const week = (from: string): Week => ({ from, days: 7, flights: 1000 });
const flights: FlightsFile = {
  license: "", source: "", maybe: [], weeks: ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"].map(week),
  routes: [["AAA", "BBB", "UAL", [7, 7, 7, 6], 0], ["BBB", "AAA", "UAL", [1, 1, 0, 1], 2], ["AAA", "CCC", "UAL", [7, 7, 7, 0], 9], ["AAA", "CCC", "ZZZ", [7, 7, 7, 7], 0]],
};
const airports: AirportsFile = { license: "", source: "", airports: [["AAA", "Alpha", "Alpha Airport", "US", 40, -100, 24, "KAAA", 0], ["BBB", "Beta", "Beta Airport", "US", 45, -90, 10, "KBBB", 0], ["CCC", "Gamma", "Gamma Airport", "US", 30, -90, 0, "KCCC", 0]] };
const hotel = (id: string, lat: number, lon: number): Hotel => ({ id, chain: "hyatt", brand: "Andaz", name: id, street: "", city: "", region: "", country: "US", lat, lon, web: "", seen: "2026-12-12", src: "atp" });
const region: Region = { id: "beta-us", name: "Beta", where: "", kind: "city", alias: [], pop: 1 };

const files = packFlights(flights, airports, { UAL: ["United", "UA"] }, [hotel("hyatt:near", 45.3, -90), hotel("hyatt:far", 46, -90)], [region], new Map([["hyatt:near", ["beta-us"]]]));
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

test("hotels within 40 miles are counted by chain, with the place to open for them", () => {
  expect(read<NearFile>("near.json")).toEqual({ BBB: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, "beta-us"] });
});

test("a place with few of the hotels near its airport isn't the one to open", () => {
  const near = (hotels: Hotel[], places: [string, string[]][]) => (JSON.parse(packFlights(flights, airports, { UAL: ["United", "UA"] }, hotels, [region], new Map(places)).get("near.json")!) as NearFile)["BBB"];
  const three = [hotel("hyatt:1", 45.3, -90), hotel("hyatt:2", 45.3, -90), hotel("hyatt:3", 45.3, -90)];
  expect(near([...three, hotel("hyatt:4", 45.3, -90)], [["hyatt:1", ["beta-us"]]])).toEqual([0, 0, 4, 0, 0, 0, 0, 0, 0, 0]);
  expect(near(three, [["hyatt:1", ["beta-us"]], ["hyatt:2", ["beta-us"]]])).toEqual([0, 0, 3, 0, 0, 0, 0, 0, 0, 0, "beta-us"]);
  // Most are there, but not the only Hilton.
  expect(near([...three, { ...hotel("hilton:1", 45.3, -90), chain: "hilton" }], three.map((h) => [h.id, ["beta-us"]]))?.at(-1)).toBe(0);
});

test("of two places with one name, the smaller is the one to open", () => {
  const state: Region = { ...region, id: "beta-state-us", kind: "country" };
  const here = [hotel("hyatt:1", 45.3, -90), hotel("hyatt:2", 45.3, -90)];
  const places = new Map([["hyatt:1", ["beta-us", "beta-state-us"]], ["hyatt:2", ["beta-state-us"]], ["hyatt:far", ["beta-state-us"]]]);
  expect((JSON.parse(packFlights(flights, airports, { UAL: ["United", "UA"] }, [...here, hotel("hyatt:far", 46, -90)], [state, region], places).get("near.json")!) as NearFile)["BBB"]?.at(-1)).toBe("beta-us");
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
