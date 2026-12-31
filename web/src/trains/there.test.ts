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

test("a route has the trains between its two cities, and no others", () => {
  const { heading, rows, foot, notes } = trainsThere(net, at("SFO"), at("ORD"), 3);
  expect(heading).toBe("Trains from San Francisco to Chicago");
  expect(rows[0]).toMatchObject({ name: "California Zephyr", sub: "Amtrak, direct from Emeryville", right: "1 a day", go: { from: "emeryville-us", to: "chicago-us" } });
  for (const row of rows) expect(row.go).toMatchObject({ from: "emeryville-us", to: "chicago-us" });
  // Never getting off a train and onto the next one of the same name.
  expect(rows.map((r) => r.name)).not.toContain("California Zephyr with a change");
  expect(foot).toContain("Amtrak");
  expect(notes).toEqual([]);
});

test("each train that goes there has its own line, the most often first", () => {
  const { rows } = trainsThere(net, beside("paris-fr", "Paris", "France"), beside("lyon-fr", "Lyon", "France"), 1);
  expect(rows.length).toBeGreaterThan(0);
  expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  expect(rows[0]!.sub).toMatch(/^Direct$|, direct$/);
});

test("a town that goes by another name says what it is near", () => {
  expect(townAt(net, at("SFO"))).toMatchObject({ town: { name: "Emeryville" }, near: "San Francisco" });
  expect(townAt(net, beside("chicago-us", "Chicago, Illinois", "United States", 0.6))).toMatchObject({ town: { name: "Chicago" }, near: "" });
  // Without its own, the one nearby, and none that is too far.
  expect(townAt(net, beside("chicago-us", "Elsewhere", "United States", -0.3))!.near).toBe("Elsewhere");
  expect(townAt(net, beside("emeryville-us", "Elsewhere", "United States", -5))?.town.name).not.toBe("Emeryville");
});

test("a short flight in a country without a timetable says so, and a long one has nothing to say", () => {
  const near = (city: string, lat: number) => { const x = beside("chicago-us", city, "Japan"); Object.assign(x.airports[0]!, { lat, lon: 139 }); return x; };
  const { rows, notes } = trainsThere(net, near("Tokyo", 35.6), near("Sendai", 38), 3);
  expect(rows).toEqual([]);
  expect(notes).toEqual([{ title: "We don't have train times for Japan yet.", text: "There may be trains that aren't shown here." }]);
  expect(trainsThere(net, at("SFO"), at("TYO"), 3)).toMatchObject({ rows: [], notes: [], foot: "" });
});

test("an airport named for a city far away is called by its own name", () => {
  const hahn = beside("chicago-us", "Faraway", "United States", -0.3);
  hahn.airports[0]!.label = "Faraway Field";
  expect(townAt(net, hahn)!.near).toBe("Faraway Field");
});

test("a way with one change is the next day that has one, and says which, for Trains to open on", () => {
  // The fixed set has these from Monday to Friday.
  const [macon, london] = [beside("macon-fr", "Mâcon", "France"), beside("london-gb", "London", "United Kingdom")];
  const way = (day: number) => trainsThere(net, macon, london, day).rows[0]!;
  expect(way(5)).toMatchObject({ right: "1 change", sub: expect.stringContaining("on a Monday"), go: { day: 0 } });
  expect(way(1)).toMatchObject({ right: "1 change", sub: expect.stringContaining("on a Tuesday"), go: { day: 1 } });
  // 11 hours for 170 kilometres is no way there.
  const none = trainsThere(net, beside("agde-fr", "Agde", "France"), beside("aix-en-provence-fr", "Aix-en-Provence", "France"), 4);
  expect(none.rows).toEqual([]);
  expect(none.notes[0]!.title).toBe("We didn't find a train there, direct or with one change.");
});

test("a country with only its neighbours' trains gets one note, not two that disagree", () => {
  const cc = [...net.towns.values()].find((t) => !net.covered.has(t.cc) && t.country)!;
  const there = beside(cc.id, cc.name, cc.country);
  const titles = trainsThere(net, beside(cc.id, "Elsewhere", cc.country, 3), there, 3).notes.map((n) => n.title).filter((t) => t.includes(cc.country));
  expect(titles).toHaveLength(1);
  expect(titles[0]).toMatch(/^Many trains in/);
});

test("an old timetable is dated, and one too old is hidden and says so", () => {
  expect(trainsThere(net, beside("busan-kr", "Busan", "South Korea"), beside("seoul-kr", "Seoul", "South Korea"), 3).notes.map((n) => n.title).join()).toContain("Timetable from");
  const later = new Net(read<TownsFile>(trains, "towns.json"), lines, "2027-06-01");
  const chicago = beside("chicago-us", "Chicago", "United States", 3);
  const { rows, notes } = trainsThere(later, chicago, at("ORD"), 3);
  expect(rows).toEqual([]);
  expect(notes[0]!.title).toBe("Our timetable for the United States is out of date.");
});
