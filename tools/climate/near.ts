// Which weather station speaks for an airport. Pure.
import { km, type Point } from "../../shared/geo.ts";
import { agree, type Station } from "./normals.ts";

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

/** How far to look for what the land is like, in kilometres, and the metres from which it can't be by the sea. */
const AROUND = 50;
const INLAND = 100;

/** Our airports and Meteostat's stations both have 0 for a height that nobody knows. Where the stations around are well above the sea, this is what they say, and otherwise 0 is taken as it is. */
export function heightOf(place: Spot, stations: Spot[]): number {
  if (place.height) return place.height;
  const around = stations.filter((s) => s.height && Math.abs(s.lat - place.lat) < 1 && km(s, place) <= AROUND).map((s) => s.height).sort((a, b) => a - b);
  const middle = around[around.length >> 1] ?? 0;
  return middle > INLAND ? middle : 0;
}

/**
 * The best for the heat, and the best for the rain. Rain added up from days has to agree with a published normal nearby,
 * because days nobody measured can say 0. Rainy days may come from the next station only if it gets about as much rain.
 */
export function choose(near: { gap: number; station: Station }[]): Pick<Station, "high" | "rain" | "rainy"> {
  const sorted = [...near].sort((a, b) => a.gap - b.gap).map((n) => n.station);
  const proven = sorted.filter((s) => s.rain && s.proven);
  const wet = sorted.filter((s) => s.rain && (s.proven || proven.some((p) => agree(s.rain!, p.rain!))));
  const rain = wet[0]?.rain ?? null;
  return { high: sorted.find((s) => s.high)?.high ?? null, rain, rainy: wet.find((s) => s.rainy && agree(s.rain!, rain!))?.rainy ?? null };
}
