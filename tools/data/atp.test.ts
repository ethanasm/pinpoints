import { expect, test } from "vitest";
import { inEnglish, normalise, parseFeatures, type Feature } from "./atp.ts";

const feature = (properties: Record<string, unknown>, at: [number, number] | null = [2.35, 48.86]): Feature => ({ properties, geometry: at && { type: "Point", coordinates: at } });

test("keeps the hotels before the point where a file was cut off", () => {
  const row = (ref: string) => `{"type": "Feature", "id": "1", "properties": {"ref": "${ref}"}, "geometry": null},`;
  expect(parseFeatures(`{"type":"FeatureCollection","features":[\n${row("A")}\n${row("B")}\n{"type": "Feature", "prop`).map((f) => f.properties.ref)).toEqual(["A", "B"]);
});

test("reads an Accor hotel, whose city is only in the address line", () => {
  const hotel = normalise("accor", feature({ ref: "0340", name: "IBIS STYLES ANNECY SUD", brand: "Ibis Styles", "addr:full": "76 Avenue D'Aix les Bains, 74600 SEYNOD", "addr:country": "FR", website: "https://all.accor.com/hotel/0340/index.en.shtml" }), "2026-12-12");
  expect(hotel).toMatchObject({ id: "accor:0340", name: "Ibis Styles Annecy Sud", brand: "ibis Styles", city: "Seynod", country: "FR", lat: 48.86, lon: 2.35, seen: "2026-12-12" });
});

test("uses IHG's five letter code and rebuilds a name the scraper saved as a template", () => {
  const url = "https://www.ihg.com/regent/hotels/us/en/hong-kong/hkghc/hoteldetail";
  expect(normalise("ihg", feature({ ref: url, website: url, brand: "Regent", "addr:street_address": "${hotelInfo.address.street1}", name: "${hotelInfo.brandInfo.brandName} ${hotelInfo.profile.name}" }), "2026-12-05")).toMatchObject({ id: "ihg:hkghc", name: "Regent Hong Kong", street: "" });
});

test.each(["PIC test hotel / DON'T RESERVE", "Test Hotel for the helpdesk resynch", "HOTEL DE TEST API D3 - New name for test", "Garrya Danang (Opening Quarter 1 of 2027)", "Hyde Paris sur Seine (Opening Soon)", "Novotel Hamburg HafenCity (Opening Q2 2027)", "Mama Shelter Lake Como (Opening end of 2026)", "TRIBE Cabourg (Opening in March 2027)", "TRIBE Cabourg - Opening March 2027", "Hotel Saint-Etienne Andrezieux-Boutheon (December 2026)", "EXPLORA III", "ECHO Suites Gypsum - Opening Early 2027", "Independent (SPHC) Akron Hotel"])("leaves out %s", (name) => {
  expect(normalise("accor", feature({ ref: "A1B2", name, website: "https://all.accor.com/x" }), "2026-12-12")).toBeNull();
});

test("links lead to the English page, whatever language a run had", () => {
  for (const [from, to] of [
    ["https://www.hilton.com/zh-hans/hotels/zzhxmhx-hampton-zaozhuang/", "https://www.hilton.com/en/hotels/zzhxmhx-hampton-zaozhuang/"],
    ["https://www.hilton.com/zh-hant-tw/hotels/zzhxmhx-hampton-zaozhuang/", "https://www.hilton.com/en/hotels/zzhxmhx-hampton-zaozhuang/"],
    ["https://www.marriott.com/es-419/ZUHZS", "https://www.marriott.com/ZUHZS"],
    ["https://www.hilton.com/en/hotels/abcdefg-x/", "https://www.hilton.com/en/hotels/abcdefg-x/"],
    ["https://www.marriott.com/en-us/ZUHZS", "https://www.marriott.com/ZUHZS"],
    ["https://www.marriott.com/de/ZUHZS", "https://www.marriott.com/ZUHZS"],
    ["https://www.marriott.com/ZUHZS", "https://www.marriott.com/ZUHZS"],
  ] as const) expect(inEnglish(from)).toBe(to);
});

test("reads a Wyndham hotel, with the brand as people know it", () => {
  const hotel = normalise("wyndham", feature({ ref: "59037", name: "WaterWalk Extended Stay Charlotte - Arrowood", brand: "waterwalk", "addr:street_address": "1 Arrowood Rd", "addr:city": "Charlotte", "addr:state": "NC", "addr:country": "US", website: "https://www.wyndhamhotels.com/waterwalk/charlotte-north-carolina/waterwalk-charlotte" }), "2026-12-26");
  expect(hotel).toMatchObject({ id: "wyndham:59037", brand: "WaterWalk", city: "Charlotte", region: "NC", country: "US" });
});

test("a position of 0,0 or none is no position", () => {
  const p = { ref: "ABCDE", name: "A Hotel", website: "https://www.marriott.com/ABCDE" };
  expect(normalise("marriott", feature(p, [0, 0]), "2026-12-12")?.lat).toBeNull();
  expect(normalise("marriott", feature(p, null), "2026-12-12")?.lat).toBeNull();
});

test("drops an email address typed in where the street or the city goes", () => {
  const url = "https://www.wyndhamhotels.com/days-inn/town-china/days-hotel-town";
  expect(normalise("wyndham", feature({ ref: "64008", website: url, brand: "Days Inn", name: "Days Hotel by Wyndham Town", "addr:street_address": "someone@example.com", "addr:city": "Town" }), "2026-12-26")).toMatchObject({ street: "", city: "Town" });
  expect(normalise("wyndham", feature({ ref: "58914", website: url, brand: "Days Inn", name: "Days Hotel by Wyndham Town", "addr:street_address": "5 Fun @ Sun Road", "addr:city": "someone@example.com" }), "2026-12-26")).toMatchObject({ street: "5 Fun @ Sun Road", city: "" });
});
