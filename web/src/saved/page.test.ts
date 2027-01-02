import { expect, test } from "vitest";
import type { AirportSpots, LinesFile, NearFile, RoutesFile, TownsFile } from "../../../shared/packed.ts";
import { areaBox, holds } from "../../../shared/geo.ts";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import { packCommittedTrains } from "../../../tools/site/trains.ts";
import type { Hotel, Place } from "../data.ts";
import { Net as Flights } from "../flights/net.ts";
import type { Saved } from "../saved.ts";
import { Net as Trains } from "../trains/net.ts";
import { readView } from "../url.ts";
import { allKnown, groupOf, listed, middle, openHotelAt, opens, readGroup, rowOf, sayFlight, sayTrain, sceneOf, writeGroup } from "./page.ts";

const at = (address: string, when = 1): Saved => ({ at: address, name: address, note: "A note", when, ...(address.startsWith("?hotel") && { spot: [43.77, 11.25] as [number, number] }) });
const W = { id: "marriott:flrwh", chain: "marriott", brand: "W Hotels", name: "W Florence", lat: 43.77492, lon: 11.25114 } as Hotel;
const json = <T,>(files: Map<string, string>, name: string) => JSON.parse(files.get(name)!) as T;
const air = packCommittedFlights("web/e2e/data")!.files;
const flights = new Flights(json<RoutesFile>(air, "routes.json"), json<AirportSpots>(air, "airports.json"), json<NearFile>(air, "near.json"));
const rail = packCommittedTrains("web/e2e/data", "2026-12-30")!.files;
const trains = new Trains(json<TownsFile>(rail, "towns.json"), [...rail.keys()].filter((n) => n !== "towns.json").map((n) => json<LinesFile>(rail, n)), "2026-12-30");
const now = Date.parse(flights.to);

test("an airport and a town are places, and what goes between them or belongs to a company is routes", () => {
  expect(["?in=maui-us-hi", "?fly=SFO", "?train=paris-fr", "?fly=SFO&airline=UAL"].map(groupOf)).toEqual(["places", "places", "places", "places"]);
  expect(["?fly=SFO~TYO", "?airline=UAL", "?train=paris-fr~lyon-fr", "?rail=amtrak"].map(groupOf)).toEqual(["routes", "routes", "routes", "routes"]);
  expect(groupOf("?hotel=hyatt:a")).toBe("hotels");
});

test("one taken off stays in its place until the list is opened again", () => {
  const [a, b, c] = [at("?in=a", 1), at("?in=b", 2), at("?in=c", 3)];
  expect(listed([c, a], [c, b, a])).toEqual([c, b, a]);
  expect(listed([c, a], [])).toEqual([c, a]);
});

test("a hotel opens on the map around it, and where it is now if its spot was corrected", () => {
  const view = readView(openHotelAt("?hotel=marriott:flrwh", [43.77, 11.25]));
  expect(view.hotel).toBe("marriott:flrwh");
  expect(holds(areaBox(view.active)!, W)).toBe(true);
  const moved = rowOf(at("?hotel=marriott:flrwh"), { hotel: { ...W, lat: 44.5 } });
  expect(areaBox(readView(moved.open!).active)![1]).toBeGreaterThan(44);
});

test("a hotel saved from an airport's list opens in that list, until its spot is somewhere else", () => {
  const ring = "near:FLR,43.81,11.205,64.4";
  const hotel = { ...at("?hotel=marriott:flrwh"), via: `?in=${ring}&chain=marriott` };
  const { open, sub } = rowOf(hotel, {});
  expect(sub).toBe("Hotel · A note · near FLR");
  expect(readView(open!)).toMatchObject({ active: ring, chains: ["marriott"], hotel: "marriott:flrwh" });
  // Its brand was renamed since, and the filter would hide it.
  const renamed = { ...hotel, via: `?in=${ring}&chain=marriott&brand=${encodeURIComponent("marriott/W Hotels")}` };
  expect(readView(rowOf(renamed, { hotel: { ...W, brandKey: "marriott/W Hotels" } }).open!).brands).toEqual(["marriott/W Hotels"]);
  expect(readView(rowOf(renamed, { hotel: { ...W, brandKey: "marriott/W" } }).open!)).toMatchObject({ active: ring, chains: [], brands: [], hotel: "marriott:flrwh" });
  const moved = rowOf(hotel, { hotel: { ...W, lat: 46 } });
  expect([moved.sub, readView(moved.open!).active.startsWith("near:")]).toEqual(["Hotel · W Hotels, Marriott Bonvoy", false]);
});

test("says what the data does now, what was kept until then, and plainly when something is gone", () => {
  const hotel = at("?hotel=marriott:flrwh");
  expect(rowOf(hotel, {})).toMatchObject({ name: "?hotel=marriott:flrwh", sub: "Hotel · A note" });
  expect(rowOf(hotel, { hotel: W })).toMatchObject({ name: "W Florence", sub: "Hotel · W Hotels, Marriott Bonvoy" });
  expect(rowOf(hotel, { hotel: null })).toEqual({ name: hotel.name, sub: "No longer on our list, so it may have closed" });
  expect(rowOf(at("?in=x"), { place: { count: 25 } as Place }).sub).toBe("Place · A note · 25 hotels");
  expect(rowOf(at("?in=x"), { place: null }).open).toBeUndefined();
  expect(rowOf(at("?fly=SFO~LHR"), {}).sub).toBe("A note");
  expect(rowOf(at("?fly=SFO~LHR"), { said: sayFlight(flights, "?fly=SFO~LHR", now) }).sub).toMatch(/^Flight · \d+ airlines? nonstop/);
  expect(rowOf(at("?fly=QQQ~LHR"), { said: sayFlight(flights, "?fly=QQQ~LHR", now) }).sub).toBe("Not in the latest flights");
  expect(rowOf(at("?train=paris-fr"), { said: sayTrain(trains, "?train=paris-fr") }).sub).toMatch(/^A note · \d+ places by direct train$/);
});

test("the two ways of one train are saved apart, and each says where it goes", () => {
  const [out, home] = ["", "&back"].map((way) => sayTrain(trains, `?rail=amtrak&line=california-zephyr${way}`).line);
  expect([out, home].map((l) => l?.startsWith("Amtrak, to "))).toEqual([true, true]);
  expect(out).not.toBe(home);
});

test("only current nonstop flights on the saved airline can be tracked", () => {
  const route = "?fly=SFO~LHR&airline=UAL";
  const flight = sayFlight(flights, route, now).nonstop!;
  expect(flight.airline?.iata).toBe("UA");
  expect(flight.pairs.map((p) => p.legs.map((leg) => leg.airline.code))).toEqual([["UAL"]]);
  expect(sayFlight(flights, route, now + 43 * 86_400_000).nonstop).toBeUndefined();
  for (const at of ["?fly=SFO", "?airline=UAL", "?fly=SFO~LHR&airline=ZZZ", "?fly=SFO~LHR&airline=ASA"]) {
    expect(sayFlight(flights, at, now).nonstop).toBeUndefined();
  }
});

test("the map has the hotels, the flights and the trains, each to be opened from there", () => {
  const items = [at("?hotel=marriott:flrwh"), at("?fly=SFO~LHR"), at("?train=paris-fr~lyon-fr"), at("?rail=amtrak"), at("?in=somewhere")];
  const scene = sceneOf("k", items, { said: (a) => (a.startsWith("?fly") ? sayFlight(flights, a, now) : sayTrain(trains, a)), spot: (s) => s.spot, tracks: undefined });
  expect(scene.dots.map((d) => d.place.id)).toEqual(expect.arrayContaining(["?hotel=marriott:flrwh", "?fly=SFO~LHR 0", "?fly=SFO~LHR 1"]));
  expect(scene.ready!.filter((r) => r.on.includes("?fly=SFO~LHR"))).toHaveLength(1);
  // Curved, not straight.
  expect(scene.ready!.find((r) => r.on.includes("?fly=SFO~LHR"))!.points.length).toBeGreaterThan(10);
  expect(scene.ready!.some((r) => r.on.includes("?train=paris-fr~lyon-fr"))).toBe(true);
  // A company has no one place, and where a place is may not be known yet.
  expect(scene.dots.some((d) => d.place.id === "?rail=amtrak" || d.place.id === "?in=somewhere")).toBe(false);
  // Flights from before the limit aren't drawn.
  expect(sayFlight(flights, "?fly=SFO~LHR", now + 90 * 86_400_000).scene).toBeUndefined();
});

test("a saved airport that is also the end of a saved route is one dot, and opens the airport", () => {
  for (const items of [[at("?fly=SFO"), at("?fly=SFO~LHR")], [at("?fly=SFO~LHR"), at("?fly=SFO")]]) {
    const { dots } = sceneOf("k", items, { said: (a) => sayFlight(flights, a, now), spot: () => undefined, tracks: undefined });
    expect(dots).toHaveLength(2);
    expect(dots.map((d) => opens(d.place.id)).sort()).toEqual(["?fly=SFO", "?fly=SFO~LHR"]);
  }
});

test("two saved hotels on one spot each have a dot", () => {
  const two = sceneOf("k", [at("?hotel=accor:a"), at("?hotel=accor:b")], { said: () => undefined, spot: (s) => s.spot, tracks: undefined });
  expect(two.dots.map((d) => d.place.id)).toEqual(["?hotel=accor:a", "?hotel=accor:b"]);
});

test("routes that end in one place share its dot, which lights them all", () => {
  const { dots, ready } = sceneOf("k", [at("?fly=SFO~LHR"), at("?fly=LHR~SFO")], { said: (a) => sayFlight(flights, a, now), spot: () => undefined, tracks: undefined });
  expect(dots).toHaveLength(2);
  for (const { on } of ready!) expect(on).toEqual(expect.arrayContaining(dots.map((d) => d.place.id)));
});

test("the map waits for every place, flight and train, but not for what won't come", () => {
  const none = { places: false, hotels: true, flights: false, trains: false };
  const items = [at("?in=maui-us-hi"), at("?hotel=hyatt:a"), at("?fly=SFO~LHR")];
  expect(allKnown(items, () => false, none)).toBe(false);
  expect(allKnown(items, (a) => a.startsWith("?fly"), none)).toBe(false);
  expect(allKnown(items, (a) => a.startsWith("?in"), { ...none, flights: true })).toBe(true);
  expect(allKnown([at("?hotel=hyatt:a")], () => false, none)).toBe(true);
});

test("what is shown is in the address", () => {
  expect([readGroup("?saved"), readGroup("?saved=hotels"), readGroup("?saved=x")]).toEqual(["", "hotels", ""]);
  expect([writeGroup(""), writeGroup("routes")]).toEqual(["?saved", "?saved=routes"]);
});

test("the middle of a place is among its hotels, on both sides of the date line too", () => {
  const spots = (...lons: number[]) => lons.map((lon) => ({ lat: -17, lon }) as Hotel);
  expect(middle([])).toBeUndefined();
  expect(Math.abs(middle(spots(178, 179, -179, -178))![1])).toBeGreaterThan(177);
  expect(middle(spots(10, 11, 90))![1]).toBeCloseTo(11);
});
