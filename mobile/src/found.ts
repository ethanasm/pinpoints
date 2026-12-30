// Finds saved hotels in the data again. Pure, so it can be tested without a phone.
import type { Hotel } from "../../web/src/data.ts";
import { hotelOf, type Saved } from "../../web/src/saved.ts";
import { areaAround } from "./near.ts";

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
