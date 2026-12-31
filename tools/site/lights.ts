// The hotels as lights on the globe of the start screen: one for each patch of ground that has any.
import type { Hotel } from "../../shared/data.ts";

/** The side of a patch, in degrees. */
const CELL = 0.4;

/** Longitude and latitude in tenths of a degree and how many hotels, three numbers a light, the smallest lights first. */
export function lights(hotels: Pick<Hotel, "lat" | "lon">[]): number[] {
  const cells = new Map<string, { lat: number; lon: number; n: number }>();
  for (const { lat, lon } of hotels) {
    const key = `${Math.floor(lat / CELL)} ${Math.floor(lon / CELL)}`;
    const cell = cells.get(key) ?? { lat: 0, lon: 0, n: 0 };
    cells.set(key, { lat: cell.lat + lat, lon: cell.lon + lon, n: cell.n + 1 });
  }
  return [...cells.values()].sort((a, b) => a.n - b.n).flatMap(({ lat, lon, n }) => [Math.round((lon / n) * 10), Math.round((lat / n) * 10), n]);
}
