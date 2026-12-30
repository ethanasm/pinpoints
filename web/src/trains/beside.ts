// The nonstop flights between two towns, to show beside the train. Pure.
import type { Net, Spot } from "../flights/net.ts";
import { START, writeFlights } from "../flights/view.ts";
import { age } from "../flights/words.ts";
import { distance } from "../side/globe.ts";
import type { Town } from "./net.ts";
import { count } from "./words.ts";

/** How far from the middle of a town its airports can be, in kilometres. Paris Beauvais and London Southend are the airlines' idea of near. */
const REACH = 55;

export interface Planes {
  /** Flights a week, and how many airlines. */
  n: number;
  airlines: number;
  /** The address of this route on the Flights side. */
  url: string;
}

/** The airports of a town, as the Flights side has them: all a city's, or the nearest with flights. */
export function airportsOf(net: Net, town: Town): Spot | undefined {
  const { lat, lon } = town.stations[0]!;
  const near = [...net.airports.values()].flatMap((a) => { const far = distance(a, { lat, lon }); return far < REACH ? [{ a, far, n: net.legs({ code: a.code, label: "", airports: [a] }).reduce((n, l) => n + l.n, 0) }] : []; });
  // The busiest one says which city this is: a big airport 30 km out, not the airfield next door.
  const main = near.sort((a, b) => b.n - a.n)[0];
  if (!main?.n) return undefined;
  return [...net.cities.values()].find((c) => c.airports.includes(main.a)) ?? net.spot(main.a.code);
}

/** Null when there are none, or when the flights are too old to go by. */
export function planesIn(net: Net, from: Town, to: Town): Planes | null {
  const [a, b] = [airportsOf(net, from), airportsOf(net, to)];
  if (!a || !b || a.airports.some((x) => b.airports.includes(x)) || age(net.to) === "gone") return null;
  const legs = net.between(a, b).flatMap((p) => p.legs);
  return legs.length ? { n: legs.reduce((n, l) => n + l.n, 0), airlines: new Set(legs.map((l) => l.airline)).size, url: writeFlights({ ...START, from: a.code, to: b.code }) } : null;
}

export const planeWords = ({ n, airlines }: Planes) => ({ right: n ? (n < 7 ? `about ${n} a week` : `about ${Math.round(n / 7)} a day`) : "Nonstop", under: `${count(airlines, "airline")}, nonstop` });
