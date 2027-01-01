// The flight data in data/, and the rule for what is shown from it.
import { cityOf } from "./airports.ts";

/** As Vacation Price Tracker spells them too. */
export type Alliance = "STAR_ALLIANCE" | "ONEWORLD" | "SKYTEAM";

/** A week of tracked flights, Monday to Sunday. `days` is how many of its days the archive had. `short` is set when a day beside it is missing, so a few of its flights are. */
export interface Week {
  from: string;
  days: number;
  flights: number;
  short?: true;
}

/** The middle time in the air of one week's flights, in minutes, and how many were timed. 0 for a week with none, or from before they were timed. */
export type Timed = [minutes: number, flights: number] | 0;

/** One airline one way between two airports: flights in each week of `weeks`, how long before the end of the last one it was last seen, in days, and how long they took. */
export type RouteRow = [from: string, to: string, airline: string, counts: number[], quiet: number, times?: Timed[]];

export interface FlightsFile {
  license: string;
  source: string;
  weeks: Week[];
  routes: RouteRow[];
  /** Tracked, but not yet known to be real. Kept so that their counts are there if a later week settles it. Shown only when the way back is known to be real. */
  maybe: RouteRow[];
}

/** `departures` is how many flights a week usually leave it, tracked or not. `feet` is its height above the sea. */
export type AirportRow = [code: string, city: string, name: string, country: string, lat: number, lon: number, departures: number, icao: string, feet: number];

export interface AirportsFile {
  license: string;
  source: string;
  airports: AirportRow[];
}

/** Flights in four weeks that make a route, both ways together, and the days it can go unseen and still be shown. */
const ENOUGH = 6;
const RECENT = 7;
/** Flights in four weeks that make a route nobody was tracked flying back on: five a week. */
const ONE_WAY = 20;

/** Flights timed in four weeks before their time says anything. One alone may have circled for an hour. */
const TIMED = 3;
/** And how many of its flights have to be. Where nearly all were lost on the way, the few that weren't are odd ones, such as two flights with a stop nobody saw. */
const SHARE = 0.2;

/** The middle of a list, each number counted as often as it weighs. */
function middle(list: [value: number, weight: number][]): number {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  let left = sorted.reduce((sum, [, weight]) => sum + weight, 0) / 2;
  return sorted.find(([, weight]) => (left -= weight) <= 0)![0];
}

/**
 * How long an airline usually takes on a route, in minutes, from leaving the ground to touching down, or a few minutes less where no receiver hears them on the ground. Nothing when
 * too few of its flights were seen at both ends. A timetable says more, because it counts the taxiing: 34 minutes on a usual US flight.
 */
export function minutesOf([, , , counts, , times = []]: RouteRow): number | undefined {
  const timed = times.filter((t) => t !== 0);
  const flown = counts.reduce((sum, n) => sum + n, 0);
  return timed.reduce((sum, [, n]) => sum + n, 0) < Math.max(TIMED, flown * SHARE) ? undefined : middle(timed);
}

/** One airline one way, as shown. `n` is flights a week. */
export interface Shown {
  from: string;
  to: string;
  airline: string;
  n: number;
  quiet: number;
}

/**
 * The routes to show: tracked both ways, six times in four weeks, and at least once in the last
 * seven days. That keeps a flight that goes once a week, even when tracking missed one each way.
 * Days the archive lacks loosen the numbers, and a week that lacks some and has no flights may be why one is short.
 *
 * Both ways, because a few flights there and none back are something else: planes that fog sent to the wrong
 * airport and that hopped over the next day, or empty ones being moved. In October 2026, US airlines'
 * own records had 3 of the 30 routes like that. Some long routes do go one way only, such as Seoul
 * to Mexico City. Those fly most days, and only the way they were tracked is shown.
 *
 * Never between two airports of one city: those are nearly always planes being moved. In October 2026, US airlines'
 * own records had none of the 14 that this rule would otherwise have shown there.
 */
export function routesShown({ weeks, routes, maybe = [] }: Pick<FlightsFile, "weeks" | "routes"> & Partial<FlightsFile>): Shown[] {
  const last = weeks.at(-1);
  if (!last?.days) return [];
  const part = weeks.reduce((sum, w) => sum + w.days, 0) / 28;
  const total = (row?: RouteRow) => row?.[3].reduce((sum, n) => sum + n, 0) ?? 0;
  const known = new Set(routes);
  const all = new Map([...maybe, ...routes].map((r) => [`${r[0]}-${r[1]} ${r[2]}`, r]));
  return [...all.values()].flatMap((row): Shown[] => {
    const [from, to, airline, counts, quiet] = row;
    if (cityOf(from) && cityOf(from) === cityOf(to)) return [];
    const back = all.get(`${to}-${from} ${airline}`);
    // One way of the two has to be a flight that is known to be real.
    if (!total(row) || !(known.has(row) || (back && known.has(back)))) return [];
    const missed = weeks.some((w, i) => w.days < 7 && !counts[i] && !back?.[3][i]) ? 1 : 0;
    const both = total(back) ? total(row) + total(back) >= Math.max(2, Math.round(ENOUGH * part) - missed) : total(row) >= ONE_WAY * part;
    if (!both || Math.min(quiet, total(back) ? back![4] : quiet) >= RECENT + (7 - last.days)) return [];
    return [{ from, to, airline, n: Math.max(1, Math.round((counts.at(-1)! * 7) / last.days)), quiet }];
  });
}
