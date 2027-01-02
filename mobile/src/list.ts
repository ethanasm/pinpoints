// The hotels near an airport as a list of its own, with its own programs and brands. Its screen has it in its address,
// written as on the site, so that it stays as it was left whatever is ticked on the other tabs. Pure functions.
import { ringOf } from "../../shared/geo.ts";
import type { Hotel } from "../../web/src/data.ts";
import type { Filters } from "../../web/src/filter.ts";
import { openHotelAt } from "../../web/src/saved/page.ts";
import type { Item } from "../../web/src/saved.ts";
import { readView, writeView } from "../../web/src/url.ts";

export const writeList = (area: string, { chains, brands }: Filters): string => writeView({ places: [area], active: area, chains: [...chains], brands: [...brands], hotel: "" });
export function readList(list: string): { id: string; filters: Filters } {
  const { active, chains, brands } = readView(list);
  return { id: active, filters: { chains: new Set(chains), brands: new Set(brands) } };
}

/** What its screen is given. expo-router decodes what a screen is given once more than it was encoded, which would cut "JO&JOE" in two. */
export const listParam = (list: string): { list: string } => ({ list: encodeURIComponent(list) });

/** The list that a saved hotel was saved from, and its airport. Nothing for one saved elsewhere, or that has moved away from there. */
export function listOf({ at, spot, via }: Item, hotel: Hotel | undefined): { list: string; code: string } | undefined {
  const where = hotel ? [hotel.lat, hotel.lon] as const : spot;
  if (!via || !where) return undefined;
  const { id, filters } = readList(openHotelAt(at, where, via, hotel));
  const code = ringOf(id)?.code;
  return code ? { list: writeList(id, filters), code } : undefined;
}
