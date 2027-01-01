import { expect, test } from "vitest";
import type { LinesFile, TownsFile } from "../../../shared/packed.ts";
import { ringOf } from "../../../shared/geo.ts";
import { packCommittedTrains } from "../../../tools/site/trains.ts";
import { Net } from "./net.ts";
import { companyPage, hotelsAt, keyOf, lostOf, lostPage, placePage, placeWords, routePage, servicePage, stopsOf, tripWords } from "./page.ts";
import { servicesOf } from "./service.ts";
import { readTrains } from "./view.ts";

// The browser tests' small fixed set, on the day it is from.
const DAY = "2026-12-30";
const files = packCommittedTrains("web/e2e/data", DAY)!.files;
const read = <T>(name: string) => JSON.parse(files.get(name)!) as T;
const net = new Net(read<TownsFile>("towns.json"), [...files.keys()].filter((n) => n !== "towns.json").map((n) => read<LinesFile>(n)), DAY);
const spot = (id: string) => net.spot(id)!;

test("a place groups where its trains go by how long they take, and every one is on the map", () => {
  const paris = spot("paris-fr");
  const page = placePage(net, paris, readTrains("?train=paris-fr"));
  expect(page.groups.flatMap(([, list]) => list)).toHaveLength(page.all.length);
  expect(page.scene.dots.filter((d) => !d.main)).toHaveLength(page.all.length);
  for (const [name, list] of page.groups) if (name === "Under 2 hours") for (const d of list) expect(d.best).toBeLessThan(120);
  const [d] = page.all;
  expect(placeWords(net, paris, d!, "").name).toBe(d!.town.name);
  // A tap on a town is the route there, and on the place itself nothing.
  expect(page.follow(d!.town.id)).toMatchObject({ from: "paris-fr", to: d!.town.id });
  expect(page.follow("paris-fr")).toBeUndefined();
});

test("a route lists the trains of a day, and the one that is open is the one on the map", () => {
  const view = readTrains("?train=paris-fr~lyon-fr");
  const page = routePage(net, spot("paris-fr"), spot("lyon-fr"), view, 1, "");
  expect(page.trips.length).toBeGreaterThan(1);
  const trip = page.trips[1]!;
  const open = routePage(net, spot("paris-fr"), spot("lyon-fr"), view, 1, keyOf(trip));
  expect([page.scene.bold, open.scene.bold]).toEqual([false, true]);
  const stops = stopsOf(trip, "");
  expect(stops).toHaveLength(trip.j - trip.i + 1);
  expect(tripWords(trip, false).times).toBe(`${stops[0]!.time} to ${stops.at(-1)!.time}`);
  expect([stops[0]!.end, stops.at(-1)!.end]).toEqual([true, true]);
});

test("one route of a company opens on a day it runs, both ways", () => {
  const service = servicesOf(net, "amtrak").find((s) => s.ways[1].length)!;
  const out = servicePage(net, service, readTrains(`?rail=amtrak&line=${service.id}`), 2, "");
  const back = servicePage(net, service, readTrains(`?rail=amtrak&line=${service.id}&back`), 2, "");
  expect([out.both, out.back, back.back]).toEqual([true, false, true]);
  expect(out.runs[out.day]).toBeGreaterThan(0);
  expect(out.trip!.line).not.toBe(back.trip!.line);
});

test("a company lists its routes, or its places with a hotel chain picked", () => {
  expect(companyPage(net, "amtrak", readTrains("?rail=amtrak")).listed).toBe("route");
  const page = companyPage(net, "amtrak", readTrains("?rail=amtrak&chain=hilton"));
  expect([page.listed, page.clear]).toEqual(["place", true]);
  for (const d of page.scene.dots) expect(Number(d.note)).toBeGreaterThan(0);
});

test("hotels are the area around the station that has some", () => {
  const [station] = spot("paris-fr").stations;
  const none = { ...station!, near: station!.near.map(() => 0) };
  const some = { ...none, label: "Here", near: [0, 3, 0, 0, 0, 0, 0] };
  expect(hotelsAt([none], "")).toBeNull();
  const near = hotelsAt([none, some], "hilton")!;
  expect(near.station.label).toBe("Here");
  expect(ringOf(near.area)).toMatchObject({ lat: some.lat, lon: some.lon, reach: 1.61 });
});

test("a place without trains here is never said to have none", () => {
  const lost = lostOf(net, { id: "tokyo-jp-13", name: "Tokyo", kind: "city", where: "Tokyo, Japan" })!;
  expect(lost).toMatchObject({ country: "Japan", cc: "", whole: false });
  const page = lostPage(net, lost);
  expect(page.title).toBe("We can't show trains from Tokyo yet");
  expect(page.note.text).toContain("There may well be plenty of trains.");
  expect(lostOf(net, { id: "@1,2,3,4", name: "Map area", kind: "area", where: "", box: [1, 2, 3, 4] })).toBeUndefined();
});

test("trains that don't stop on the way are on the map too, for where their railway is another", () => {
  const all = [...net.companies.keys()].flatMap((id) => servicesOf(net, id));
  const service = all.find((s) => s.fast.length)!;
  const ends = new Set([...service.track, ...service.fast].map((pair) => pair.map((s) => s.id).sort().join()));
  for (const { stops } of service.lines) for (let i = 1; i < stops.length; i++) expect(ends).toContain([stops[i - 1]!.id, stops[i]!.id].sort().join());
  expect(companyPage(net, service.company.id, readTrains("?rail=" + service.company.id)).scene.fast!.length).toBeGreaterThan(0);
});
