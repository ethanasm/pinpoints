import { expect, test } from "vitest";
import type { Hotel } from "../../shared/data.ts";
import type { Division, Hit } from "./geo.ts";
import { buildRegions, displayName, inRing } from "./regions.ts";

const division = (id: string, subtype: string, name: string, country: string, path: string[], more: Partial<Division> = {}): Division => ({ id, subtype, name, en: null, country, region: null, population: null, path: [...path, id], ...more });
const hotel = (id: string, lat: number, lon: number, country = "US"): Hotel => ({ id, chain: "hyatt", brand: "Hyatt", name: id, street: "", city: "", region: "", country, lat, lon, web: "", seen: "2026-12-12", src: "atp" });
const hit = (hotel: string, division: string, how: Hit["how"] = "land"): Hit => ({ hotel, division, how });

const US = division("us", "country", "United States", "US", []);
const HI = division("hi", "region", "Hawaii", "US", ["us"], { region: "US-HI" });
const MAUI = division("mc", "county", "Maui County", "US", ["us", "hi"], { region: "US-HI", population: 164637 });

test("Maui County is called Maui, and its official name still finds it", () => {
  const { regions, hotelRegions } = buildRegions([hotel("a", 20.7, -156.4)], [hit("a", "mc")], [US, HI, MAUI], []);
  expect(regions.find((r) => r.name === "Maui")).toMatchObject({ id: "maui-us-hi", where: "Hawaii, United States", alias: ["Maui County"] });
  // Hawaii and the United States come from what is above the county.
  expect(hotelRegions.get("a")).toEqual(["hawaii-us", "maui-us-hi", "united-states"]);
});

test("a beach hotel just off the coastline borrows its places from its neighbour", () => {
  const hotels = [hotel("inland", 20.7, -156.4), hotel("beach", 20.702, -156.41), hotel("far", 25, -156.4)];
  const { hotelRegions } = buildRegions(hotels, [hit("inland", "mc"), hit("beach", "us", "sea"), hit("far", "us", "sea")], [US, HI, MAUI], []);
  expect(hotelRegions.get("beach")).toContain("maui-us-hi");
  expect(hotelRegions.get("far")).toEqual(["united-states"]);
});

test("a city that has no outline is found through the hotels' addresses", () => {
  const list = [division("gb", "country", "United Kingdom", "GB", []), division("en", "region", "England", "GB", ["gb"], { region: "GB-ENG" }), division("ws", "county", "Westminster", "GB", ["gb", "en"], { region: "GB-ENG" }), division("ld", "locality", "London", "GB", ["gb", "en", "ws"], { region: "GB-ENG", population: 8908083 })];
  const { regions } = buildRegions([hotel("a", 51.5, -0.15, "GB")], [hit("a", "ws"), hit("a", "ld", "mail")], list, []);
  expect(regions.find((r) => r.name === "London")).toMatchObject({ kind: "city", where: "England, United Kingdom", pop: 8908083 });
});

test("a city and a state with one name and the same hotels become one place", () => {
  const list = [division("at", "country", "Österreich", "AT", [], { en: "Austria" }), division("w1", "region", "Wien", "AT", ["at"], { en: "Vienna", region: "AT-9" }), division("w2", "locality", "Wien", "AT", ["at", "w1"], { en: "Vienna", region: "AT-9", population: 1900000 })];
  const { regions } = buildRegions([hotel("a", 48.2, 16.3, "AT")], [hit("a", "w1"), hit("a", "w2")], list, []);
  expect(regions.filter((r) => r.name === "Vienna")).toMatchObject([{ kind: "city", where: "Austria", pop: 1900000, alias: ["Wien"] }]);
});

test("a place keeps its id when a bigger one with the same name turns up", () => {
  const a = division("aaaaaaaa-1", "locality", "Springfield", "US", ["us"], { region: "US-XX" });
  const b = division("bbbbbbbb-1", "locality", "Springfield", "US", ["us"], { region: "US-XX" });
  const hotels = [hotel("1", 40, -90), hotel("2", 42, -90), hotel("3", 42.1, -90)];
  const first = buildRegions(hotels.slice(0, 1), [hit("1", "aaaaaaaa-1")], [US, a, b], []);
  expect(first.regions.map((r) => r.id)).toContain("springfield-us-xx");
  const next = buildRegions(hotels, [hit("1", "aaaaaaaa-1"), hit("2", "bbbbbbbb-1"), hit("3", "bbbbbbbb-1")], [US, a, b], [], first.ids);
  expect(next.hotelRegions.get("1")).toContain("springfield-us-xx");
  expect(next.hotelRegions.get("2")).toContain("springfield-us-xx-bbbb");
});

test("a town that is gone never gives its id away, and has it again when it returns", () => {
  const a = division("aaaaaaaa-1", "locality", "Springfield", "US", ["us"], { region: "US-XX" });
  const b = division("bbbbbbbb-1", "locality", "Springfield", "US", ["us"], { region: "US-XX" });
  const [one, two] = [hotel("1", 40, -90), hotel("2", 42, -90)];
  const first = buildRegions([one], [hit("1", "aaaaaaaa-1")], [US, a, b], []);
  const without = buildRegions([], [], [US, a, b], [], first.ids);
  const other = buildRegions([two], [hit("2", "bbbbbbbb-1")], [US, a, b], [], without.ids);
  expect(other.hotelRegions.get("2")).toContain("springfield-us-xx-bbbb");
  const back = buildRegions([one, two], [hit("1", "aaaaaaaa-1"), hit("2", "bbbbbbbb-1")], [US, a, b], [], other.ids);
  expect(back.hotelRegions.get("1")).toContain("springfield-us-xx");
});

test("a merged place keeps its id when only one of its twins is left", () => {
  const county = division("cccccccc-1", "county", "Fatih", "TR", ["tr"], { region: "TR-34" });
  const city = division("dddddddd-1", "locality", "Fatih", "TR", ["tr"], { region: "TR-34" });
  const tr = division("tr", "country", "Turkey", "TR", []);
  const list = [hotel("1", 41, 29, "TR"), hotel("2", 41.01, 29, "TR")];
  const both = buildRegions(list, [hit("1", "dddddddd-1"), hit("1", "cccccccc-1"), hit("2", "cccccccc-1")], [tr, county, city], []);
  expect(both.regions.map((r) => r.id)).toEqual(["fatih-tr-34", "turkey"]);
  const left = buildRegions(list.slice(1), [hit("2", "cccccccc-1")], [tr, county, city], [], both.ids);
  expect(left.regions.map((r) => r.id)).toEqual(["fatih-tr-34", "turkey"]);
});

test("an id is not free again after its place merges into a twin, and comes back if they part", () => {
  const at = (id: string) => division(id, "locality", "Spring", "TR", ["tr"], { region: "TR-34" });
  const [a, b, c, tr] = [at("aaaaaaaa-1"), at("bbbbbbbb-1"), at("cccccccc-1"), division("tr", "country", "Turkey", "TR", [])];
  const list = [hotel("1", 41, 29, "TR"), hotel("2", 42, 29, "TR"), hotel("3", 43, 29, "TR"), hotel("4", 44, 29, "TR")];
  const all = [tr, a, b, c];
  const id = (built: ReturnType<typeof buildRegions>, h: string) => built.hotelRegions.get(h)!.filter((r) => r !== "turkey");
  const apart = buildRegions(list, [hit("1", "aaaaaaaa-1"), hit("2", "bbbbbbbb-1")], all, []);
  expect([id(apart, "1"), id(apart, "2")]).toEqual([["spring-tr-34"], ["spring-tr-34-bbbb"]]);
  const merged = buildRegions(list, [hit("1", "aaaaaaaa-1"), hit("1", "bbbbbbbb-1"), hit("2", "bbbbbbbb-1")], all, [], apart.ids);
  expect(id(merged, "1")).toHaveLength(1);
  const third = buildRegions(list, [hit("1", "aaaaaaaa-1"), hit("1", "bbbbbbbb-1"), hit("2", "bbbbbbbb-1"), hit("4", "cccccccc-1")], all, [], merged.ids);
  expect(id(third, "1")).toEqual(id(merged, "1"));
  expect(id(third, "4")).toEqual(["spring-tr-34-cccc"]);
  const parted = buildRegions(list, [hit("1", "aaaaaaaa-1"), hit("2", "bbbbbbbb-1"), hit("4", "cccccccc-1")], all, [], third.ids);
  expect([id(parted, "1"), id(parted, "2")]).toEqual([["spring-tr-34"], ["spring-tr-34-bbbb"]]);
});

test("a travel name keeps its id beside a town with the same name", () => {
  const ring: [number, number][] = [[39, 19], [39, 21], [40, 21], [40, 19]];
  const travel = [{ name: "Corfu", where: "Greece", aliases: [], ring }];
  const town = division("eeeeeeee-1", "locality", "Corfu", "GR", ["gr"]);
  const gr = division("gr", "country", "Greece", "GR", []);
  const list = [hotel("1", 39.6, 19.9, "GR"), hotel("2", 39.7, 19.8, "GR"), hotel("3", 39.5, 19.9, "GR")];
  const first = buildRegions(list.slice(0, 1), [hit("1", "eeeeeeee-1")], [gr, town], travel);
  expect(first.regions.find((r) => r.id === "corfu")).toMatchObject({ kind: "travel" });
  const next = buildRegions(list, [hit("1", "eeeeeeee-1")], [gr, town], travel, first.ids);
  expect(next.regions.find((r) => r.id === "corfu")).toMatchObject({ kind: "travel" });
});

test("a city with one hotel doesn't swallow the county around it", () => {
  const county = division("c1", "county", "Cádiz", "ES", ["es"], { region: "ES-AN" });
  const city = division("c2", "locality", "Cádiz", "ES", ["es"], { region: "ES-AN" });
  const list = [1, 2, 3, 4].map((n) => hotel(`${n}`, 36 + n / 10, -6, "ES"));
  const { regions } = buildRegions(list, [hit("1", "c2"), ...list.map((h) => hit(h.id.split(":").at(-1)!, "c1"))], [division("es", "country", "Spain", "ES", []), county, city], []);
  expect(regions.filter((r) => r.name === "Cádiz").map((r) => r.kind).sort()).toEqual(["city", "county"]);
});

test("New York the state and New York the city stay apart", () => {
  const list = [US, division("ny", "region", "New York", "US", ["us"], { region: "US-NY" }), division("nyc", "locality", "New York", "US", ["us", "ny"], { region: "US-NY" })];
  const hotels = ["a", "b", "c"].map((id, i) => hotel(id, 41 + i, -74));
  const { regions } = buildRegions(hotels, [hit("a", "ny"), hit("a", "nyc"), hit("b", "ny"), hit("c", "ny")], list, []);
  expect(regions.filter((r) => r.name === "New York").map((r) => r.kind).sort()).toEqual(["city", "region"]);
});

test("hand-drawn regions keep the hotels inside their outline", () => {
  const ring: [number, number][] = [[0, 0], [0, 10], [10, 10]];
  expect(inRing(2, 8, ring)).toBe(true);
  expect(inRing(8, 2, ring)).toBe(false);
  const { regions } = buildRegions([hotel("a", 2, 8)], [], [US], [{ name: "Wine Country", where: "Somewhere", aliases: ["Wine"], ring }, { name: "Empty", where: "", aliases: [], ring: [[50, 50], [50, 51], [51, 51]] }]);
  expect(regions.map((r) => r.id)).toEqual(["united-states", "wine-country"]);
});

test("Hawaiian county names with an ʻokina become the islands' names", () => {
  expect(displayName(division("1", "county", "Hawaiʻi County", "US", []))).toEqual({ name: "Hawaii Island", alias: ["Hawaiʻi County", "Big Island", "Big Island of Hawaii"] });
  expect(displayName(division("1", "county", "Kauaʻi County", "US", []))?.name).toBe("Kauai");
});

test("Puerto Rico and Hong Kong stand on their own, not under a country", () => {
  const list = [division("cn", "country", "China", "CN", []), division("hk", "dependency", "Hong Kong SAR", "HK", ["cn"]), division("c", "locality", "Hong Kong", "HK", ["cn", "hk"]), division("w", "locality", "Wan Chai", "HK", ["cn", "hk"])];
  const { regions, hotelRegions } = buildRegions([hotel("a", 22.3, 114.2, "HK"), hotel("b", 22.4, 114.2, "HK"), hotel("c", 22.5, 114.2, "HK")], [hit("a", "c"), hit("a", "w"), hit("b", "hk"), hit("c", "hk")], list, []);
  expect(hotelRegions.get("a")).toEqual(["hong-kong", "wan-chai-hk"]);
  expect(regions.map((r) => r.where)).toEqual(["", "Hong Kong"]);
});

test.each([
  [division("1", "region", "دبي", "AE", [], { en: "Dubai Emirate" }), "Dubai"],
  [division("1", "county", "City of Edinburgh", "GB", []), "Edinburgh"],
  [division("1", "county", "杭州市", "CN", [], { en: "Hangzhou City" }), "Hangzhou"],
  [division("1", "locality", "Mexico City", "MX", []), "Mexico City"],
  [division("1", "region", "Alba / Scotland", "GB", []), "Scotland"],
  [division("1", "locality", "Panama City", "US", []), "Panama City"],
  [division("1", "county", "日本", "JP", []), undefined],
])("shows a name people use", (d, name) => expect(displayName(d)?.name).toBe(name));
