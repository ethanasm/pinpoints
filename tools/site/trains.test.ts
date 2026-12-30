import { expect, test } from "vitest";
import type { Hotel } from "../../shared/data.ts";
import type { LinesFile, TownsFile } from "../../shared/packed.ts";
import type { StationsFile, TrainsFile } from "../../shared/trains.ts";
import { Net } from "../../web/src/trains/net.ts";
import { nameWithin, packTrains } from "./trains.ts";

const at = (name: string, lat: number, lon: number): [string, number, number, number] => [name, lat, lon, 0];
const file = (country: string, more: Partial<TrainsFile>): TrainsFile => ({ source: country, license: "", country, week: "2027-01-11", read: "2026-12-30", zone: "Europe/Paris", stations: [], trains: [], ...more });
const stations: StationsFile = { license: "", source: "", stations: [[48, 2, "Alpha", "", "FR", []], [48.02, 2, "Alpha", "", "FR", []], [46, 3, "Beta", "South", "FR", []], [44, 9, "Beta", "North", "FR", []]] };
const files = new Map([["fr", file("FR", {
  stations: [at("Alpha Est", 48, 2), at("Alpha Ouest", 48.02, 2), at("Beta", 46, 3), at("Beta", 44, 9)],
  trains: [["Rail", "Fast", [0, 2, 3], [0, 0, 60, 65, 200, 200], [[480, 127, "1"]]], ["Rail", "Fast", [1, 2], [0, 0, 70, 70], [[600, 3, "2"]]]],
})]]);
const hotel = (lat: number): Hotel => ({ id: "hyatt:1", chain: "hyatt", brand: "Andaz", name: "", street: "", city: "", region: "", country: "FR", lat, lon: 2, web: "", seen: "", src: "atp" });
const pack = (all = files, today = "2026-12-30") => packTrains(all, stations, [hotel(48.005), hotel(48.3)], today);
const read = <T>(name: string) => JSON.parse(pack().get(name)!) as T;

test("stations are gathered in towns, with the hotels a mile around each", () => {
  expect(read<TownsFile>("towns.json").towns.map(([id, name, , , , stops]) => [id, name, stops.map((s) => [s[0], s[3], s[4]?.[2]])])).toEqual([
    ["alpha-fr", "Alpha", [["Est", 60, 1], ["Ouest", 60, undefined]]],
    // Two towns with one name keep their regions in their ids.
    ["beta-north-fr", "Beta", [["", 60, undefined]]],
    ["beta-south-fr", "Beta", [["", 60, undefined]]],
  ]);
});

test("a town's outer stations, too far from each other, are joined by the one between them", () => {
  const [a, b, c] = [[48, "Alpha South"], [48.4, "Alpha"], [48.8, "Alpha North"]] as [number, string][];
  const row = (lat: number) => [lat, 2, "Alpha", "", "FR", []] as StationsFile["stations"][number];
  const all = new Map([["fr", file("FR", { stations: [a!, c!, b!].map(([lat, name]) => at(name, lat, 2)), trains: [["Rail", "Fast", [0, 1, 2], [0, 0, 60, 65, 200, 200], [[480, 127, "1"]]]] })]]);
  const { towns } = JSON.parse(packTrains(all, { ...stations, stations: [row(48), row(48.4), row(48.8)] }, [], "2026-12-30").get("towns.json")!) as TownsFile;
  expect(towns.map(([id, , , , , stops]) => [id, stops.length])).toEqual([["alpha-fr", 3]]);
});

test("a town whose name has no Latin letters still gets an id", () => {
  const cyrillic: StationsFile = { ...stations, stations: stations.stations.map((s) => (s[2] === "Alpha" ? [s[0], s[1], "Злочів", "", "FR", []] : s)) };
  const { towns } = JSON.parse(packTrains(files, cyrillic, [], "2026-12-30").get("towns.json")!) as TownsFile;
  expect(towns.every(([id]) => id)).toBe(true);
});

test("trains are packed in steps, in UTC", () => {
  expect(read<LinesFile>("fr.json").trains).toEqual([
    ["Rail", "Fast", [0, 3, -1], [60, 5, 135], [[420, 127, "1"]], ""],
    ["Rail", "Fast", [1, 2], [70], [[540, 3, "2"]], ""],
  ]);
});

test("a file too old to show is left out, and with none left there is nothing to pack", () => {
  expect(() => pack(files, "2027-03-01")).toThrow("no train data");
  expect(pack(new Map([["fr", { ...files.get("fr")!, asOf: "2026-11-01" }]]), "2027-03-01").has("fr.json")).toBe(true);
});

test("a site built with a timetable too old to show says so, not that it never had one", () => {
  const two = pack(new Map([["fr", files.get("fr")!], ["kr", { ...files.get("fr")!, country: "KR", asOf: "2026-11-01" }]]), "2027-03-01");
  const towns = JSON.parse(two.get("towns.json")!) as TownsFile;
  expect(towns.old).toEqual([["fr", "FR"]]);
  expect([...new Net(towns, [JSON.parse(two.get("kr.json")!) as LinesFile], "2027-03-01").stale]).toEqual(["FR"]);
});

test("a station is named without its town, or what every station is", () => {
  const name = (own: string, town: string, alias: string[] = [], country = "FR") => nameWithin([{ feed: country.toLowerCase(), name: own }], country.toLowerCase(), town, alias, country);
  expect(name("Paris Gare de Lyon Hall 1 - 2", "Paris")).toBe("Gare de Lyon");
  expect(name("S+U Berlin Hauptbahnhof", "Berlin", [], "DE")).toBe("Hbf");
  expect(name("S Südkreuz Bhf (Berlin)", "Berlin", [], "DE")).toBe("Südkreuz");
  expect(name("Milano Centrale", "Milan", ["Milano"], "IT")).toBe("Centrale");
  expect(name("Gand-Saint-Pierre / Gent-Sint-Pieters", "Ghent", ["Gent"], "BE")).toBe("Sint-Pieters");
  expect(name("Denver Amtrak Station", "Denver", [], "US")).toBe("");
  expect(name("Nîmes Pont du Gard", "Nîmes")).toBe("Pont du Gard");
});
