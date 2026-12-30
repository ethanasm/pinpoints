// The flight data in data/, and the rule for what is shown from it.

/** A week of tracked flights, Monday to Sunday. `days` is how many of its days the archive had. `short` is set when a day beside it is missing, so a few of its flights are. */
export interface Week {
  from: string;
  days: number;
  flights: number;
  short?: true;
}

/** One airline one way between two airports: flights in each week of `weeks`, and how long before the end of the last one it was last seen, in days. */
export type RouteRow = [from: string, to: string, airline: string, counts: number[], quiet: number];

export interface FlightsFile {
  license: string;
  source: string;
  weeks: Week[];
  routes: RouteRow[];
  /** Tracked, but not yet known to be real. Kept so that their counts are there if a later week settles it. Never shown. */
  maybe: RouteRow[];
}

/** `departures` is how many flights a week usually leave it, tracked or not. `feet` is its height above the sea. */
export type AirportRow = [code: string, city: string, name: string, country: string, lat: number, lon: number, departures: number, icao: string, feet: number];

export interface AirportsFile {
  license: string;
  source: string;
  airports: AirportRow[];
}

/** Flights in four weeks that make a route, and the days it can go unseen and still be shown. */
const ENOUGH = 4;
const RECENT = 7;

/**
 * The flights a week to show for a route, or 0 if it isn't one: seen at least four times in four
 * weeks and at least once in the last seven days. Days the archive lacks loosen both.
 */
export function weekly(weeks: Week[], counts: number[], quiet: number): number {
  const last = weeks.length - 1;
  if (!weeks[last]?.days) return 0;
  const days = weeks.reduce((sum, w) => sum + w.days, 0);
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (total < Math.max(2, Math.floor((ENOUGH * days) / 28)) || quiet >= RECENT + (7 - weeks[last]!.days)) return 0;
  return Math.max(1, Math.round((counts[last]! * 7) / weeks[last]!.days));
}
