// The words on the page that depend on a hotel or a count.
import { ALONE, CITIES } from "../../shared/airports.ts";
import { km, type Point } from "../../shared/geo.ts";
import { fold } from "../../shared/text.ts";
import type { Hotel, Place } from "./data.ts";
import { chainName } from "./filter.ts";

export const hotels = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "hotel" : "hotels"}`;

/** "the United States" but "Tuscany", for use after "in". */
export const inside = (name: string) => (/^(Map|Station) area/.test(name) ? `the ${name[0]!.toLowerCase()}${name.slice(1)}` : /^(United|Netherlands|Philippines|Bahamas|Maldives|Seychelles|Gambia|Czech Republic|Dominican Republic|French Riviera|Florida Keys|Cotswolds|Dolomites|Hamptons)\b|(Islands|Coast|Republic|Emirates|Bay Area|airport area|Highlands|Lakes)$/.test(name) ? `the ${name}` : name);

/** "Chicago Midway", for an airport of a city with several. The hotels know no other airports' names. */
export function airportName(code: string): string {
  const city = CITIES.find(([, , airports]) => airports[code]);
  if (!city) return "the airport";
  const name = city[2][code]!;
  return ALONE.has(code) || name === city[1] ? name : `${city[1]} ${name}`;
}
/** "0.3 mi", and "12 mi" from ten on. */
export const miles = (a: Point, b: Point) => { const far = km(a, b) / 1.609344; return `${far < 10 ? Math.max(0.1, far).toFixed(1).replace(/\.0$/, "") : Math.round(far)} mi`; };
/** The nearest first. */
export const nearest = <T extends Point>(list: readonly T[], to: Point): T[] => list.map((one) => [km(one, to), one] as const).sort((a, b) => a[0] - b[0]).map(([, one]) => one);

const chainWord = (h: Hotel) => chainName(h.chain).split(" ")[0]!;
const plainBrand = (brand: string) => fold(brand).replace(/^the /, "").replace(/ (by hyatt|hotels|resorts and spas|resorts spas)$/, "");

/** "Westin, Marriott Bonvoy", or just "Hyatt Regency" when the brand already says the chain. */
export const brandAndChain = (h: Hotel) => (h.brand.includes(chainWord(h)) ? h.brand : `${h.brand}, ${chainName(h.chain)}`);

/** The brand, when the hotel's name doesn't already say it. */
export const missingBrand = (h: Hotel) => (h.brand.startsWith("Other") || ` ${fold(h.name)} `.includes(` ${plainBrand(h.brand)} `) ? "" : h.brand);

/** A name short enough for the map. */
export function shortName(h: Hotel): string {
  const short = h.name.split(/, | - /)[0]!.replace(/ by (Marriott|Hilton|Hyatt|IHG)\b/, "").replace(/ (Golf )?(Resort )?(&|and) Spa( Resort)?$/, "");
  // "Sheraton" alone says nothing, so "Sheraton Resort & Spa, Tokoriki Island" stays whole.
  return h.brand.startsWith(short) ? h.name : short;
}

const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
export const day = (iso: string) => date.format(new Date(`${iso}T00:00:00Z`));

/** How sure we are that the hotel is still there. */
export function confirmed(h: Hotel, now = Date.now()): string {
  // Against today and not the build date, so it still shows if the weekly refresh ever stops.
  const old = now - Date.parse(h.seen) > 60 * 86_400_000;
  return old ? `Last confirmed ${day(h.seen)}. Check it's still open before you go.` : `Last confirmed ${day(h.seen)}`;
}

const KIND: Record<Place["kind"], string> = { country: "Country", region: "Region", county: "County", city: "City", area: "Neighborhood", travel: "Area" };

/** The line under a place in the search. Says what kind of place it is when two would read the same. */
export function placeLine(place: Place, all: Place[]): string {
  const twin = all.some((p) => p !== place && p.name === place.name && p.where === place.where);
  return [twin ? KIND[place.kind] : "", place.where].filter(Boolean).join(twin ? " in " : "") || KIND[place.kind];
}

export const website = (h: Hotel) => (/^https?:\/\//.test(h.web) ? h.web : "");
export const addressLine = (h: Hotel) => [h.name, h.street, h.area].filter(Boolean).join(", ");
/** The way there, from wherever someone is, in Google Maps. */
export const directions = (h: Hotel) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addressLine(h))}`;
/** The hotel's own page on Google Maps. A position would only drop a bare pin, so this looks it up by name and address. */
export const googleMaps = (h: Hotel) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressLine(h))}`;
