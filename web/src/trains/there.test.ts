import { expect, test } from "vitest";
import type { AirportSpots, LinesFile, RoutesFile, TownsFile } from "../../../shared/packed.ts";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import { packCommittedTrains } from "../../../tools/site/trains.ts";
import { Net as Flights, type Airport } from "../flights/net.ts";
import { Net } from "./net.ts";
import { townAt, trainsThere } from "./there.ts";

// The browser tests' small fixed set, on the day it is from.
const DAY = "2026-12-30";
const trains = packCommittedTrains("web/e2e/data", DAY)!.files;
const planes = packCommittedFlights("web/e2e/data")!.files;
const read = <T>(files: Map<string, string>, name: string) => JSON.parse(files.get(name)!) as T;
const lines = [...trains.keys()].filter((n) => n !== "towns.json").map((n) => read<LinesFile>(trains, n));
const net = new Net(read<TownsFile>(trains, "towns.json"), lines, DAY);
const flights = new Flights(read<RoutesFile>(planes, "routes.json"), read<AirportSpots>(planes, "airports.json"), {});
const at = (code: string) => flights.spot(code)!;
/** An airport where a town with trains is, or `off` degrees north of it. */
const beside = (id: string, city: string, country: string, off = 0) => {
  const { lat, lon } = net.spot(id)!.stations[0]!;
  const airport: Airport = { code: "XXX", city, label: city, country, lat: lat + off, lon, share: 100, near: [], place: "" };
  return { code: "XXX", label: city, airports: [airport] };
};

test("a route has the train there, and the routes from where it lands", () => {
  const { way, from, foot } = trainsThere(net, at("SFO"), at("ORD"), 3);
  expect(way).toMatchObject({ name: "California Zephyr", sub: "Emeryville to Chicago", go: { from: "emeryville-us", to: "chicago-us" } });
  expect(from!.heading).toBe("Train routes from Chicago");
  expect(from!.go.from).toBe("chicago-us");
  expect(from!.rows.length).toBeGreaterThan(0);
  expect(from!.rows.length).toBeLessThanOrEqual(4);
  for (const row of from!.rows) expect(row.go).toMatchObject({ company: "amtrak", from: "" });
  expect(foot).toContain("Amtrak");
});

test("a town that goes by another name says what it is near", () => {
  expect(townAt(net, at("SFO"))).toMatchObject({ town: { name: "Emeryville" }, near: "San Francisco" });
  expect(townAt(net, beside("chicago-us", "Chicago, Illinois", "United States", 0.6))).toMatchObject({ town: { name: "Chicago" }, near: "" });
  // Without its own, the one nearby, and none that is too far.
  expect(townAt(net, beside("chicago-us", "Elsewhere", "United States", -0.3))!.near).toBe("Elsewhere");
  expect(townAt(net, beside("emeryville-us", "Elsewhere", "United States", -5))?.town.name).not.toBe("Emeryville");
});

test("a country without a timetable says so, and never that it has no trains", () => {
  const { way, from, notes } = trainsThere(net, at("SFO"), at("TYO"), 3);
  expect([way, from]).toEqual([undefined, undefined]);
  expect(notes).toEqual([{ title: "We don't have train times for Japan yet.", text: "There may be trains that aren't shown here." }]);
});

test("an old timetable is dated, and one too old is hidden and says so", () => {
  expect(trainsThere(net, at("SFO"), beside("seoul-kr", "Seoul", "South Korea"), 3).notes.map((n) => n.title).join()).toContain("Timetable from");
  const later = new Net(read<TownsFile>(trains, "towns.json"), lines, "2027-06-01");
  const { from, notes } = trainsThere(later, at("SFO"), at("ORD"), 3);
  expect(from).toBeUndefined();
  expect(notes[0]!.title).toBe("Our timetable for the United States is out of date.");
});
