// Which weather station speaks for an airport. Pure.
import { km, type Point } from "../../shared/geo.ts";
import type { Station } from "./normals.ts";

/**
 * How far away and how much higher or lower a station may be. Between pairs of stations this far apart, highs differ by
 * about 1 °C and by 2 in one pair of ten. Height matters more than distance: 300 metres make it 3 and more.
 */
const FAR = 75;
const HIGHER = 250;
/** Metres of height that count like a kilometre of distance. */
const PER_KM = 4;

export interface Spot extends Point {
  /** Metres above the sea. */
  height: number;
}

/** How badly a station fits, or null when it can't speak for the place at all. */
export function gap(place: Spot, at: Spot): number | null {
  if (Math.abs(place.lat - at.lat) > 1) return null;
  const [far, higher] = [km(place, at), Math.abs(place.height - at.height)];
  return far <= FAR && higher <= HIGHER ? far + higher / PER_KM : null;
}

/** The best for the heat, and the best for the rain. Both figures on rain come from one station, unless none has both. */
export function choose<T extends Station>(near: { gap: number; station: T }[]): { heat: T | null; rain: T | null } {
  const sorted = [...near].sort((a, b) => a.gap - b.gap).map((n) => n.station);
  return { heat: sorted.find((s) => s.high) ?? null, rain: sorted.find((s) => s.rain && s.rainy) ?? sorted.find((s) => s.rain) ?? null };
}
