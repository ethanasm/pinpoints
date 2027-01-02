import { expect, test } from "vitest";
import type { ChainId } from "../../shared/chains.ts";
import type { AirportSpots, LinesFile, NearFile, RoutesFile, TownsFile } from "../../shared/packed.ts";
import { packCommittedFlights } from "../../tools/site/flights.ts";
import { packCommitted } from "../../tools/site/pack.ts";
import { packCommittedTrains } from "../../tools/site/trains.ts";
import { Data, type Hotel, type Place } from "./data.ts";
import { Net as Flights } from "./flights/net.ts";
import { readFlights } from "./flights/view.ts";
import { flightLine, trainLine } from "./said.ts";
import { both, flightItem, has, hotelItem, hotelOf, kindOf, placeItem, placeOf, readSaved, trainItem, withItem, without, writeSaved, type Saved } from "./saved.ts";
import { Net as Trains } from "./trains/net.ts";
import { servicesOf } from "./trains/service.ts";
import { readTrains } from "./trains/view.ts";
import { readView } from "./url.ts";

const tuscany = { id: "tuscany-it", name: "Tuscany", where: "Italy" } as Place;
const hotel = { id: "marriott:FLRWH", name: "W Florence", chain: "marriott", brand: "W Hotels", lat: 43.77, lon: 11.25 } as Hotel;
const at = (address: string, when: number): Saved => ({ at: address, name: address, note: "", when });

test("each is kept by its address on the site, without what only narrows the page", async () => {
  expect(placeItem(tuscany)).toEqual({ at: "?in=tuscany-it", name: "Tuscany", note: "Italy" });
  expect(hotelItem(hotel)).toEqual({ at: "?hotel=marriott:FLRWH", name: "W Florence", note: "W Hotels, Marriott Bonvoy", spot: [43.77, 11.25] });
  expect(flightItem(readFlights("?fly=SFO~TYO&chain=hyatt"), "San Francisco to Tokyo")).toEqual({ at: "?fly=SFO~TYO", name: "San Francisco to Tokyo", note: "Nonstop route" });
  expect(flightItem(readFlights("?fly=SFO&by=airline"), "San Francisco")).toMatchObject({ at: "?fly=SFO", note: "SFO" });
  expect(trainItem(readTrains("?train=birmingham-us"), "Birmingham", "", "Alabama").note).toBe("Alabama");
  expect(trainItem(readTrains("?train=paris-fr~lyon-fr&day=tue&chain=hyatt"), "Paris to Lyon").at).toBe("?train=paris-fr~lyon-fr");
  expect(trainItem(readTrains("?rail=amtrak&line=coast-starlight&back&day=tue"), "Coast Starlight", "Amtrak, to Seattle")).toEqual({ at: "?rail=amtrak&line=coast-starlight&back", name: "Coast Starlight", note: "Amtrak, to Seattle" });
  // A part of the map has no name to keep it by.
  expect(placeItem({ ...tuscany, box: [0, 0, 1, 1] })).toBeUndefined();
  // What is around an airport has one, and what is around a station doesn't.
  const files = packCommitted("web/e2e/data").files;
  const data = await Data.load(async (name) => JSON.parse(files.get(name)!));
  const around = (id: string) => placeItem(data.place(id)!);
  expect(around("near:SJD,23.152,-109.721,64.4")).toEqual({ at: "?in=near:SJD,23.152,-109.721,64.4", name: "SJD airport area", note: "Within 40 miles" });
  expect(around("near:43.776,11.248,1.61")).toBeUndefined();
});

test("with an airline or a company picked, it is about that one there", () => {
  expect(flightItem(readFlights("?fly=SFO&airline=UAL"), "San Francisco", "United")).toMatchObject({ at: "?fly=SFO&airline=UAL", name: "San Francisco, United" });
  expect(flightItem(readFlights("?airline=UAL"), "United", "United").name).toBe("United");
  expect(trainItem(readTrains("?train=paris-fr&rail=sncf"), "Paris", "SNCF").name).toBe("Paris, SNCF");
});

test("the address says what it is", () => {
  expect(["?in=tuscany-it", "?hotel=marriott:FLRWH", "?fly=SFO", "?airline=UAL", "?train=paris-fr", "?rail=amtrak", "?fly", "?train", "/", "nonsense"].map(kindOf)).toEqual(["places", "hotels", "flights", "flights", "trains", "trains", undefined, undefined, undefined, undefined]);
  expect([placeOf("?in=tuscany-it"), hotelOf("?hotel=marriott:FLRWH")]).toEqual(["tuscany-it", "marriott:FLRWH"]);
});

test("the newest is first, and one that is put back returns to where it was", () => {
  const [a, b, c] = [at("?in=a", 1), at("?in=b", 2), at("?in=c", 3)];
  const list = [a, b, c].reduce(withItem, [] as Saved[]);
  expect(list).toEqual([c, b, a]);
  expect(withItem(list, at("?in=a", 9))).toBe(list);
  const fewer = without(list, b.at);
  expect([has(fewer, b.at), has(fewer, a.at)]).toEqual([false, true]);
  expect(withItem(fewer, b)).toEqual(list);
  expect(both(list, [at("?in=d", 4), a])).toEqual([at("?in=d", 4), c, b, a]);
});

test("a hotel keeps the airport and the filters of the list it was saved from, and nothing else of that page", () => {
  const ring = "near:FLR,43.81,11.205,64.4";
  const saved = hotelItem(hotel, `?in=${ring}&in=tuscany-it&on=${ring}&chain=marriott&hotel=marriott:FLRWH&utm_source=x`);
  expect(saved.via).not.toMatch(/tuscany|hotel|utm/);
  expect(hotelItem(hotel, "?in=tuscany-it").via).toBeUndefined();
  expect(readView(saved.via!)).toMatchObject({ places: [ring], active: ring, chains: ["marriott"] });
  expect(readView(saved.via!).hotel).toBeFalsy();
  expect(readSaved(writeSaved([{ ...saved, when: 1 }]))).toEqual([{ ...saved, when: 1 }]);
  // One from an older copy has none, and one that makes no sense goes without the hotel.
  for (const via of [undefined, 3, "?in=tuscany-it", "https://example.com/", "?fly=SFO"]) expect(readSaved(JSON.stringify([{ ...hotelItem(hotel), when: 1, via }]))).toEqual([{ ...hotelItem(hotel), when: 1 }]);
});

test("reads back what it wrote, and leaves out only what makes no sense", () => {
  const list: Saved[] = [{ ...hotelItem(hotel), when: 5 }, { ...placeItem(tuscany)!, when: 4 }];
  expect(readSaved(writeSaved(list))).toEqual(list);
  const odd = [null, 3, {}, { at: "?fly", name: "x", when: 1 }, { ...list[0], spot: undefined }, { ...list[0], spot: [1, "2"] }, list[1], list[1]];
  expect(readSaved(JSON.stringify(odd))).toEqual([list[1]]);
  expect([readSaved(""), readSaved("{}"), readSaved('[{"at":')]).toEqual([null, null, null]);
});

test("a flight says what the newest file has for it", () => {
  const files = packCommittedFlights("web/e2e/data")!.files;
  const read = <T>(name: string) => JSON.parse(files.get(name)!) as T;
  const net = new Flights(read<RoutesFile>("routes.json"), read<AirportSpots>("airports.json"), read<NearFile>("near.json"));
  const now = Date.parse(net.to);
  expect(flightLine(net, "?fly=SFO", now)).toMatch(/^\d+ nonstop destinations$/);
  expect(flightLine(net, "?fly=SFO~HND", now)).toMatch(/^\d+ airlines? nonstop/);
  expect(flightLine(net, "?airline=UAL", now)).toMatch(/^\d+ airports, \d+ routes$/);
  expect([flightLine(net, "?fly=QQQ", now), flightLine(net, "?airline=QQQ", now)]).toEqual([null, null]);
  // Too old to go by, so it says nothing.
  expect(flightLine(net, "?fly=SFO", now + 60 * 86_400_000)).toBe("");
});

test("and so does a train", () => {
  const files = packCommittedTrains("web/e2e/data", "2026-12-30")!.files;
  const read = <T>(name: string) => JSON.parse(files.get(name)!) as T;
  const net = new Trains(read<TownsFile>("towns.json"), [...files.keys()].filter((n) => n !== "towns.json").map((n) => read<LinesFile>(n)), "2026-12-30");
  expect(trainLine(net, "?train=paris-fr")).toMatch(/^\d+ places by direct train$/);
  expect(trainLine(net, "?train=paris-fr~lyon-fr")).toMatch(/direct trains/);
  expect(trainLine(net, "?rail=amtrak")).toMatch(/^\d+ routes?$/);
  const line = servicesOf(net, "amtrak")[0]!;
  expect(trainLine(net, `?rail=amtrak&line=${line.id}`)).toBe(line.company.name);
  expect(["?train=nowhere-xx", "?rail=nobody", "?rail=amtrak&line=gone"].map((a) => trainLine(net, a))).toEqual([null, null, null]);
});

test("a hotel of no chain we know, or off the map, is left out and the rest stay", () => {
  const kept = (address: string, spot: number[]) => ({ at: address, name: "x", note: "", when: 1, spot });
  const list = readSaved(JSON.stringify([kept("?hotel=foo", [1, 1]), kept("?hotel=nobody:a", [1, 1]), kept("?hotel=hyatt:a", [500, 11]), kept("?hotel=hyatt:b", [1, 11])]));
  expect(list!.map((s) => s.at)).toEqual(["?hotel=hyatt:b"]);
});

test("a flight is saved with the hotel programs it was about, as one route whatever they are", () => {
  const route = { ...readFlights("?fly=SFO~CHI"), near: ["marriott", "hyatt"] as ChainId[] };
  const item = flightItem(route, "San Francisco to Chicago");
  expect([item.at, item.via]).toEqual(["?fly=SFO~CHI", "?fly=SFO~CHI&near=marriott~hyatt"]);
  expect(readSaved(JSON.stringify([{ ...item, when: 1 }]))).toEqual([{ ...item, when: 1 }]);
  // An airport has none, and neither has one that was saved before.
  for (const view of [{ ...route, to: "" }, { ...route, near: [] }]) expect(flightItem(view, "x")).not.toHaveProperty("via");
  // Nothing else gets in by it, and never another route.
  const plain = { at: item.at, name: item.name, note: item.note, when: 1 };
  for (const via of [3, "", "?in=tuscany-it", "https://example.com/", "?fly=SFO~CHI&near=nobody"]) expect(readSaved(JSON.stringify([{ ...plain, via }]))).toEqual([plain]);
  expect(readSaved(JSON.stringify([{ ...plain, via: "?fly=SFO~LHR&near=hyatt" }]))![0]!.via).toBe("?fly=SFO~CHI&near=hyatt");
});
