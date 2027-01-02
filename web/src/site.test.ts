import { expect, test } from "vitest";
import { chainOf } from "../../shared/data.ts";
import { BLANK, recolor } from "./basemap.ts";
import type { Hotel, Place } from "./data.ts";
import { aChain, brandChoices, byChain, chainChoices, hotelsOf, noneOf, matches, ofChain, toggleBrand, toggleChain, type Filters } from "./filter.ts";
import { areaBox, areaId, boundsOf, boxAround, holds, km, overlap, ringId, ringOf, within } from "../../shared/geo.ts";
import { buildIndex, mark, search } from "./search.ts";
import { airportName, brandAndChain, confirmed, directions, googleMaps, inside, miles, missingBrand, nearest, placeLine, shortName, website } from "./text.ts";
import { asksNothing, readView, writeView, type View } from "./url.ts";

const hotel = (id: string, brand: string, more: Partial<Hotel> = {}): Hotel => ({ id, chain: chainOf(id), brand, brandKey: `${chainOf(id)}/${brand}`, name: id, street: "", area: "Siena, Italy", lat: 43, lon: 11, web: "https://example.com", seen: "2026-12-12", approx: false, ...more });
const place = (id: string, name: string, where: string, more: Partial<Place> = {}): Place => ({ id, name, where, kind: "city", alias: [], pop: 0, count: 1, index: 0, shards: [], ...more });

const PLACES = [
  place("london-us-ky", "London", "Kentucky, United States", { count: 9, pop: 8000 }),
  place("london-gb-eng", "London", "England, United Kingdom", { count: 160, pop: 8_900_000 }),
  place("long-beach", "Long Beach", "California, United States", { count: 15, pop: 460_000 }),
  place("new-york-us", "New York", "United States", { kind: "region", count: 688, pop: 20_000_000 }),
  place("new-york-us-ny", "New York", "United States", { count: 250, pop: 8_000_000, alias: ["NYC", "New York City"] }),
  place("saint-louis", "Saint Louis", "Missouri, United States", { count: 36 }),
  place("cyclades", "Cyclades", "Greece", { kind: "travel", count: 47, alias: ["Santorini"] }),
  place("santorini", "Santorini", "Greece", { kind: "travel", count: 17 }),
  place("los-angeles-us-ca", "Los Angeles", "California, United States", { count: 90 }),
  place("lazio-it", "Lazio", "Italy", { kind: "region", count: 72 }),
  place("munich", "Munich", "Bavaria, Germany", { alias: ["München"], count: 60 }),
];
const index = buildIndex(PLACES);
const find = (query: string) => search(index, query).map((p) => p.id);

test("search puts the place people mean first", () => {
  expect(find("lon")[0]).toBe("london-gb-eng");
  expect(find("London kentucky")).toEqual(["london-us-ky"]);
  expect(find("nyc")).toEqual(["new-york-us-ny"]);
  expect(find("st. louis")).toEqual(["saint-louis"]);
  expect(find("munchen")).toEqual(["munich"]);
  // Its own name beats another place's other name, and initials beat a longer name's start.
  expect(find("santorini")).toEqual(["santorini", "cyclades"]);
  expect(find("la")[0]).toBe("los-angeles-us-ca");
});

test("search needs every word, matches where a place is, and offers nothing for nothing", () => {
  expect(find("italy")).toEqual(["lazio-it"]);
  expect(find("london narnia")).toEqual([]);
  expect(find("  ")).toEqual([]);
  expect(find("ondon")).toEqual([]);
});

test("the matching letters are marked as they are written", () => {
  expect(mark("New York", "yor")).toEqual(["New ", "Yor", "k"]);
  expect(mark("München", "munch")).toEqual(["", "Münch", "en"]);
  expect(mark("Tuscany", "x")).toEqual(["Tuscany", "", ""]);
});

const HOTELS = [hotel("hyatt:1", "Andaz"), hotel("hyatt:2", "Park Hyatt"), hotel("hilton:1", "Other Hilton"), hotel("hilton:2", "Conrad"), hotel("rosewood:1", "Rosewood")];
const none: Filters = { chains: new Set(), brands: new Set() };
const ids = (f: Filters) => HOTELS.filter((h) => matches(h, f)).map((h) => h.id);

test("chain and brand filters work together", () => {
  expect(ids(none)).toHaveLength(5);
  const hyatt = toggleChain(none, "hyatt");
  expect(ids(hyatt)).toEqual(["hyatt:1", "hyatt:2"]);
  const andaz = toggleBrand(hyatt, "hyatt/Andaz");
  expect(ids(andaz)).toEqual(["hyatt:1"]);
  // Swapping to another chain drops the brand, which could never match again.
  const swapped = toggleChain(toggleChain(andaz, "hilton"), "hyatt");
  expect([...swapped.brands]).toEqual([]);
  expect(ids(swapped)).toEqual(["hilton:1", "hilton:2"]);
  expect(ids(toggleChain(hyatt, "hyatt"))).toHaveLength(5);
});

test("menus count what's there and keep a ticked brand that has none", () => {
  expect(chainChoices(HOTELS, none).map((c) => c.count)).toEqual([0, 2, 2, 0, 0, 0, 1, 0, 0, 0]);
  expect(brandChoices(HOTELS, none).map((g) => g.choices.map((c) => c.name))).toEqual([["Conrad", "Other Hilton"], ["Andaz", "Park Hyatt"], ["Rosewood"]]);
  const gone = brandChoices(HOTELS, { chains: new Set(), brands: new Set(["ihg/Regent"]) }).find((g) => g.chain === "ihg")!;
  expect(gone.choices).toEqual([{ key: "ihg/Regent", name: "Regent", count: 0, on: true }]);
  expect(byChain(HOTELS).map((g) => g.chain)).toEqual(["hilton", "hyatt", "rosewood"]);
});

test("the address brings back the same view, and nonsense in it is ignored", () => {
  const view: View = { places: ["tuscany-it", "maui-us-hi"], active: "maui-us-hi", chains: ["hyatt"], brands: ["hyatt/Alila & Co"], hotel: "hyatt:oggaw" };
  expect(readView(writeView(view))).toEqual(view);
  expect(writeView({ places: [], active: "", chains: [], brands: [], hotel: "" })).toBe("/");
  expect(readView("?in=a~a~b&at=zzz&chain=motel6")).toEqual({ places: ["a", "b"], active: "a", chains: [], brands: [], hotel: "" });
});

test("bounds take the short way round the world", () => {
  expect(boundsOf([])).toBeNull();
  expect(boundsOf([{ lat: 1, lon: 10 }, { lat: -2, lon: -20 }])).toEqual([-20, -2, 10, 1]);
  // Fiji sits on both sides of the date line.
  const [west, , east] = boundsOf([{ lat: -17, lon: 177 }, { lat: -17, lon: -179 }])!;
  expect([west, east]).toEqual([177, 181]);
  expect(km({ lat: -17, lon: 179.9 }, { lat: -17, lon: -179.9 })).toBeLessThan(25);
});

test("a searched part of the map is its own address", () => {
  const id = areaId([-122.5, 37.700001, -122.3, 37.9]);
  expect(id).toBe("@-122.5,37.7,-122.3,37.9");
  expect(areaBox(id)).toEqual([-122.5, 37.7, -122.3, 37.9]);
  // A map dragged round the world more than once is still the same place.
  expect(areaId([237.5, 37.7, 237.7, 37.9])).toBe(id);
  expect(readView(writeView({ places: [id], active: id, chains: [], brands: [], hotel: "" })).places).toEqual([id]);
  expect(writeView({ places: [id], active: id, chains: [], brands: [], hotel: "" })).toBe(`?in=${id}`);
  for (const bad of ["@", "@1,2,3", "@5,0,4,1", "@0,-95,1,1", "@0,0,1,x", "@0,0,400,1", "@1.2.3,0,2,1"]) expect(areaBox(bad), bad).toBeNull();
});

test("what is around an airport or a station is its own address", () => {
  const id = ringId({ lat: 39.862, lon: -104.673, reach: 64.4, code: "DEN" });
  expect(id).toBe("near:DEN,39.862,-104.673,64.4");
  expect(ringOf(id)).toEqual({ lat: 39.862, lon: -104.673, reach: 64.4, code: "DEN" });
  expect(ringOf(ringId({ lat: 48.88, lon: 2.355, reach: 1.61, code: "" }))).toEqual({ lat: 48.88, lon: 2.355, reach: 1.61, code: "" });
  expect(writeView({ places: [id], active: id, chains: [], brands: [], hotel: "" })).toBe(`?in=${id}`);
  for (const bad of ["near", "near:", "near:DEN", "near:den,1,2,3", "near:DENV,1,2,3", "near:1,2", "near:90,2,3", "near:1,181,3", "near:1,2,0", "near:1,2,101", "near:1,2,-3", "near:1.2.3,0,2", "near:1,2,3,4", "@1,2,3,4"]) expect(ringOf(bad), bad).toBeNull();
});

test("a ring is round, and crosses the date line", () => {
  const ring = { lat: 0, lon: 179.9, reach: 64.4, code: "" };
  expect(within(ring, { lat: 0, lon: -179.9 })).toBe(true);
  expect(holds(boxAround(ring, ring.reach), { lat: 0.5, lon: -179.6 })).toBe(true);
  expect(within(ring, { lat: 0.5, lon: -179.6 })).toBe(false);
});

test("a box knows what is in it, on both sides of the date line", () => {
  const fiji = areaBox(areaId([176, -20, 182, -15]))!;
  expect(holds(fiji, { lat: -17, lon: -179 })).toBe(true);
  expect(holds(fiji, { lat: -17, lon: 177 })).toBe(true);
  expect(holds(fiji, { lat: -17, lon: 170 })).toBe(false);
  expect(holds(fiji, { lat: -21, lon: 177 })).toBe(false);
  expect(overlap(fiji, [-180, -18, -178, -16])).toBe(true);
  expect(overlap([-180, -18, -178, -16], fiji)).toBe(true);
  expect(overlap(fiji, [-170, -18, -160, -16])).toBe(false);
});

test("a box around a hotel reaches as far each way", () => {
  const siena = { lat: 43.3, lon: 11.3 };
  const [west, south, east, north] = boxAround(siena, 0.5);
  for (const edge of [{ lat: north, lon: 11.3 }, { lat: south, lon: 11.3 }, { lat: 43.3, lon: west }, { lat: 43.3, lon: east }]) expect(km(siena, edge)).toBeCloseTo(0.5, 2);
});

test("hotel names and brands read naturally", () => {
  expect(brandAndChain(hotel("marriott:1", "Westin"))).toBe("Westin, Marriott Bonvoy");
  expect(brandAndChain(hotel("hyatt:1", "Park Hyatt"))).toBe("Park Hyatt");
  expect(missingBrand(hotel("hyatt:1", "Park Hyatt", { name: "Park Hyatt Siena" }))).toBe("");
  expect(missingBrand(hotel("hyatt:1", "The Unbound Collection", { name: "Hôtel Martinez" }))).toBe("The Unbound Collection");
  expect(shortName(hotel("marriott:1", "Westin", { name: "The Westin Maui Resort & Spa, Ka'anapali" }))).toBe("The Westin Maui");
  expect(shortName(hotel("marriott:2", "Sheraton", { name: "Sheraton Resort & Spa, Tokoriki Island" }))).toBe("Sheraton Resort & Spa, Tokoriki Island");
  expect(inside("United States")).toBe("the United States");
  expect(inside("Tuscany")).toBe("Tuscany");
  expect(inside("DEN airport area")).toBe("the DEN airport area");
  expect(inside("Station area")).toBe("the station area");
  expect(inside("Map area 2")).toBe("the map area 2");
});

test("two places that read the same say what kind they are", () => {
  const [city, county] = [place("a", "Sydney", "Australia"), place("b", "Sydney", "Australia", { kind: "county" })];
  expect(placeLine(county, [city, county])).toBe("County in Australia");
  expect(placeLine(city, [city])).toBe("Australia");
});

test("an old record is flagged, and only web addresses become links", () => {
  expect(confirmed(hotel("hilton:1", "Conrad"), Date.UTC(2026, 11, 29))).toBe("Last confirmed Dec 12, 2026");
  expect(confirmed(hotel("hilton:1", "Conrad", { seen: "2026-01-03" }), Date.UTC(2026, 11, 29))).toContain("Check it's still open");
  expect(website(hotel("hilton:1", "Conrad", { web: "javascript:alert(1)" }))).toBe("");
  expect(googleMaps(hotel("hilton:1", "Conrad", { name: "Conrad & Co" }))).toBe("https://www.google.com/maps/search/?api=1&query=Conrad%20%26%20Co%2C%20Siena%2C%20Italy");
});

test("recolouring leaves unknown layers alone", () => {
  const layers = [...BLANK.layers, { id: "something_new", type: "line" as const, source: "s" }];
  const style = recolor({ ...BLANK, layers });
  expect(style.layers).toHaveLength(2);
  expect(style.layers[1]).toBe(layers[1]);
});

test("a program whose name starts with a number or ends in Hotels still reads right", () => {
  expect([aChain("hyatt"), aChain("ihg"), aChain("onehotels")]).toEqual(["a Hyatt", "an IHG", "a 1 Hotel"]);
  expect([ofChain(3, "hyatt"), ofChain(3, "onehotels")]).toEqual(["3 Hyatt", "1 Hotels: 3"]);
  expect([hotelsOf("Hyatt"), hotelsOf("1 Hotels")]).toEqual(["Hyatt hotels", "1 Hotels"]);
  expect([noneOf("Hyatt"), noneOf("Conrad Hotels"), noneOf("1 Hotels"), noneOf("25hours")]).toEqual(["No Hyatt hotels", "No Conrad hotels", "There is no 1 Hotel", "No 25hours hotels"]);
});

test("an address asks for nothing when no word in it is the map's own", () => {
  for (const query of ["", "?", "?utm_source=mail", "?subscribe=done"]) expect(asksNothing(query), query).toBe(true);
  for (const query of ["?hotels", "?in=tuscany-it", "?in=", "?chain=hyatt", "?brand=hyatt/Andaz", "?hotel=hyatt:x", "?explore", "?fly=SFO", "?airline=UAL", "?train", "?rail=amtrak", "?saved"]) expect(asksNothing(query), query).toBe(false);
});

test("how far a hotel is from its airport, and what that is called", () => {
  expect(["MDW", "EWR", "LAX", "JFK", "DEN"].map(airportName)).toEqual(["Chicago Midway", "Newark", "Los Angeles", "New York JFK", "the airport"]);
  const from = { lat: 0, lon: 0 };
  const east = (mi: number) => ({ lat: 0, lon: (mi * 1.609344) / 111.2 });
  expect([0, 1, 7.26, 9.4, 12.4].map((mi) => miles(east(mi), from))).toEqual(["0.1 mi", "1 mi", "7.3 mi", "9.4 mi", "12 mi"]);
  const list = [east(3), east(1), east(2)];
  expect(nearest(list, from)).toEqual([list[1], list[2], list[0]]);
  expect(list[0]).toEqual(east(3));
  expect(directions({ name: "A & B", street: "1 Main St", area: "Chicago" } as Hotel)).toBe("https://www.google.com/maps/dir/?api=1&destination=A%20%26%20B%2C%201%20Main%20St%2C%20Chicago");
});
