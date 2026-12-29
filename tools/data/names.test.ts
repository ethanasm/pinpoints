import { expect, test } from "vitest";
import { brandName } from "./brands.ts";
import { cleanName, nameFromSlug, titleCase } from "./names.ts";

test.each([
  ["La Maison Palmier, a Member of Design Hotels™", "La Maison Palmier, a Member of Design Hotels"],
  ["JW Marriott Hotel Beijing Central 北京珠三角JW万豪酒店", "JW Marriott Hotel Beijing Central"],
  ["上海东方美谷JW万豪酒店", "上海东方美谷JW万豪酒店"],
  ["JAYPEE RESIDENCY MANOR MUSSOORIE", "Jaypee Residency Manor Mussoorie"],
  ["SLS LUX", "SLS LUX"],
  ["Zoëtry Casa del Mar", "Zoëtry Casa del Mar"],
])("cleans %s", (raw, clean) => expect(cleanName(raw)).toBe(clean));

test("rebuilds a name from a web address", () => {
  expect(nameFromSlug("the-us-grant-a-luxury-collection-hotel-san-diego")).toBe("The US Grant, a Luxury Collection Hotel, San Diego");
  expect(nameFromSlug("the-laylow-waikiki-autograph-collection")).toBe("The Laylow Waikiki, Autograph Collection");
  expect(nameFromSlug("jw-marriott-los-cabos-beach-resort-and-spa")).toBe("JW Marriott Los Cabos Beach Resort & Spa");
  expect(titleCase("BATH AND BEACH AT THE SEA")).toBe("Bath and Beach at the Sea");
});

test("works out a brand the source left blank", () => {
  expect(brandName("accor", undefined, "Steigenberger Hotel Bremen")).toBe("Steigenberger");
  expect(brandName("hilton", undefined, "YOTEL Boston, Select by Hilton")).toBe("YOTEL");
  expect(brandName("ihg", undefined, "Ruby Lilly Munich", "https://www.ihg.com/ruby-hotels/hotels/us/en/munich/mucrl/hoteldetail")).toBe("Ruby");
  expect(brandName("hyatt", "Hyatt Partners", "Under Canvas Zion")).toBe("Under Canvas");
  expect(brandName("accor", undefined, "Kakadu Crocodile Hotel")).toBe("Other Accor");
  expect(brandName("marriott", "Fairfield Inn", "Fairfield Inn Racine")).toBe("Fairfield");
});
