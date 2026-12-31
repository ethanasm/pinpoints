import { expect, test } from "vitest";
import { fillPositions, marriottLink, missingMarriotts, strays } from "./fill.ts";
import type { Hotel } from "../../shared/data.ts";
import type { Place } from "./overture.ts";

const place = (name: string, url: string, more: Partial<Place> = {}): Place => ({ id: name, name, brand: null, lat: 1, lon: 2, confidence: 0.95, websites: [url], street: "1 Main St", city: "Town", region: null, country: "US", lodging: true, closed: false, ...more });
const find = (...places: Place[]) => missingMarriotts(places, [], "2026-12-16").map((h) => [h.id, h.brand, h.name]);

test.each([
  ["https://www.marriott.com/en-us/hotels/bobxr-the-st-regis-bora-bora-resort/overview/?scid=x", "bobxr", "the-st-regis-bora-bora-resort"],
  ["https://www.marriott.com/hotels/travel/APWSI", "apwsi", ""],
  ["https://www.marriott.com/PNHFI", "pnhfi", ""],
  ["http://www.espanol.marriott.com/hotels/travel/mexjw-jw-marriott-hotel-mexico-city-polanco/", "mexjw", "jw-marriott-hotel-mexico-city-polanco"],
  ["https://www.marriott.com/offers/a-golf-escape-off-238187/savwi-the-westin-savannah-harbor-golf-resort-and-spa", "savwi", "the-westin-savannah-harbor-golf-resort-and-spa"],
])("finds the code in %s", (url, code, slug) => expect(marriottLink(url)).toEqual({ code, slug }));

test.each(["https://www.marriott.com/", "https://www.marriott.com/hotels/hotel-deals/", "https://www.marriott.com/offers/members-save-10-percent-and-more-off-237761", "https://notmarriott.com/PNHFI", "https://www.marriott.com/loyalty.mi"])("finds none in %s", (url) => expect(marriottLink(url)).toBeNull());

test("adds the skipped brands, with the name from the web address when the place has only a brand", () => {
  expect(find(place("Westin", "https://www.marriott.com/hotels/travel/pvrwi-the-westin-resort-and-spa-puerto-vallarta"))).toEqual([["marriott:pvrwi", "Westin", "The Westin Resort & Spa Puerto Vallarta"]]);
  expect(find(place("The US Grant, a Luxury Collection Hotel, San Diego", "https://www.marriott.com/sanlc"))).toEqual([["marriott:sanlc", "The Luxury Collection", "The US Grant, a Luxury Collection Hotel, San Diego"]]);
});

test("takes the hotel rather than the bar inside it", () => {
  const url = "https://www.marriott.com/hotels/travel/auswh-w-austin";
  expect(find(place("Wet Deck Bar", url, { confidence: 0.99, lodging: false }), place("W Austin", url))).toEqual([["marriott:auswh", "W Hotels", "W Austin"]]);
});

test("leaves out closed hotels, Sonder, brands the scraper does cover, and hotels already known", () => {
  expect(find(place("The Westin Old", "https://www.marriott.com/oldwi", { closed: true }))).toEqual([]);
  expect(find(place("Sonder The Bard Apartments", "https://www.marriott.com/hotels/travel/lonab-sonder-the-bard-apartments"))).toEqual([]);
  expect(find(place("Fairfield Inn Racine", "https://www.marriott.com/hotels/travel/mkera-fairfield-inn-racine"))).toEqual([]);
  const known = missingMarriotts([place("W Austin", "https://www.marriott.com/auswh")], [], "2026-12-16");
  expect(missingMarriotts([place("W Austin", "https://www.marriott.com/auswh")], known, "2026-12-16")).toEqual([]);
});

test("positions an IHG hotel from the place that links to its page, and drops one with no position", () => {
  const base = { chain: "ihg", brand: "avid", street: "", city: "", region: "", country: "", web: "", seen: "2026-12-05", src: "atp", lat: null, lon: null } as const;
  const got = fillPositions([{ ...base, id: "ihg:abcde", name: "avid A" }, { ...base, id: "ihg:zzzzz", name: "avid Z" }], [place("avid A", "https://www.ihg.com/avidhotels/hotels/us/en/a/abcde/hoteldetail")]);
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject({ id: "ihg:abcde", lat: 1, lon: 2, country: "US", city: "Town" });
});

test("points out a new or moved hotel that is far from every town of its city's name", () => {
  const hotel = (id: string, city: string, lat: number, lon: number): Hotel => ({ id, chain: "wyndham", brand: "Ramada", name: id, street: "", city, region: "", country: "CN", lat, lon, web: "https://www.wyndhamhotels.com/", seen: "2026-12-26", src: "atp" });
  const towns = [{ city: "xiamen", country: "CN", lat: 24.48, lon: 118.09 }, { city: "suzhou", country: "CN", lat: 31.3, lon: 120.6 }, { city: "suzhou", country: "CN", lat: 33.63, lon: 116.98 }, { city: "bohe", country: "VN", lat: 21, lon: 105 }];
  const wrong = hotel("wrong digit", "Xiamen", 26.6142, 118.0978);
  const list = [wrong, hotel("right", "Xiamen", 24.6142, 118.0978), hotel("the other Suzhou", "Suzhou", 33.6, 117), hotel("no such town", "Bohe", 40, 100)];
  expect(strays(list, towns, [])).toEqual(["wrong digit wrong digit: 237 km from Xiamen"]);
  expect(strays(list, towns, [wrong])).toEqual([]);
  expect(strays(list, towns, [hotel("wrong digit", "Xiamen", 24.6142, 118.0978)])).toHaveLength(1);
});
