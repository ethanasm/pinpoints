// Finds saved hotels in the data again, for the site and the app. Pure, so it can be tested without either.
import { areaId, boxAround, type Point } from "../../shared/geo.ts";
import type { Hotel } from "./data.ts";
import { hotelOf, type Saved } from "./saved.ts";

const MILE = 1.609344;
/** The area to read the hotels of. It has to stop at the poles to be one. */
export function areaAround(from: Point, miles: number): string {
  const [west, south, east, north] = boxAround(from, miles * MILE);
  return areaId([west, Math.max(-90, south), east, Math.min(90, north)]);
}

/** Where it was, in miles, then further out in case its spot on the map was corrected. */
const LOOKS = [1, 30];

/** By address. A hotel that isn't in the data any more is left out. */
export async function findHotels(saved: Saved[], hotelsIn: (area: string) => Promise<Hotel[]>): Promise<Map<string, Hotel>> {
  const found = new Map<string, Hotel>();
  for (const { at, spot } of saved) {
    const id = hotelOf(at);
    for (const miles of LOOKS) {
      const hotel = (await hotelsIn(areaAround({ lat: spot![0], lon: spot![1] }, miles))).find((h) => h.id === id);
      if (!hotel) continue;
      found.set(at, hotel);
      break;
    }
  }
  return found;
}
