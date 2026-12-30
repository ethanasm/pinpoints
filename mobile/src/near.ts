// Which hotels are closest to where the phone is. Pure, so it can be tested without one.
import { areaId, boxAround, km, type Point } from "../../shared/geo.ts";
import type { Hotel } from "../../web/src/data.ts";

const MILE = 1.609344;
/** How far to look, in miles. It stops at the first with enough hotels. */
export const REACHES = [2, 5, 10, 25, 50, 100, 250];
const ENOUGH = 8;
/** How many of the closest hotels the map opens on. */
const SHOWN = 12;

export interface Around {
  /** Closest first. */
  hotels: Hotel[];
  miles: number;
  /** What the map opens on: where you are and the closest hotels that the filters let through, not all of them. */
  opening: Point[];
}

export const milesTo = (from: Point, to: Point) => km(from, to) / MILE;

/** The area to read the hotels of. It has to stop at the poles to be one. */
export function areaAround(from: Point, miles: number): string {
  const [west, south, east, north] = boxAround(from, miles * MILE);
  return areaId([west, Math.max(-90, south), east, Math.min(90, north)]);
}

/** Looks further out until there are enough hotels that `fits` lets through, and at least `least` miles. */
export async function around(from: Point, least: number, fits: (h: Hotel) => boolean, hotelsIn: (area: string) => Promise<Hotel[]>): Promise<Around> {
  let found: Around = { hotels: [], miles: 0, opening: [from] };
  for (const miles of REACHES) {
    if (miles < least) continue;
    const near = (await hotelsIn(areaAround(from, miles))).map((hotel) => ({ hotel, away: milesTo(from, hotel) })).filter((n) => n.away <= miles);
    const hotels = near.sort((a, b) => a.away - b.away).map((n) => n.hotel);
    const fitting = hotels.filter(fits);
    found = { hotels, miles, opening: [from, ...fitting.slice(0, SHOWN)] };
    if (fitting.length >= ENOUGH) break;
  }
  return found;
}

/** The next reach after this one, if there is one. */
export const further = (miles: number) => REACHES.find((m) => m > miles);

/** "0.4", "12". In a straight line, as nothing here knows the streets. */
export function miles(away: number): string {
  const tenths = Math.max(0.1, Math.round(away * 10) / 10);
  return tenths < 10 ? tenths.toFixed(1) : Math.round(away).toLocaleString("en-US");
}
