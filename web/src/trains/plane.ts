// The nonstop flights between two towns, to show beside the train. Loaded only for a route, and the train never waits for it.
import type { AirportSpots, RoutesFile } from "../../../shared/packed.ts";
import { Net, type Spot } from "../flights/net.ts";
import { age } from "../flights/words.ts";
import { writeFlights, START } from "../flights/view.ts";
import { distance } from "../side/globe.ts";
import type { Town } from "./net.ts";

declare const __FLIGHTS__: string;

/** How far from the middle of a town its airports can be, in kilometres. Paris Beauvais and London Southend are the airlines' idea of near. */
const REACH = 55;

let loading: Promise<Net> | undefined;
const load = (): Promise<Net> => {
  const get = async (name: string) => { const r = await fetch(`${__FLIGHTS__}/${name}.json`); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as unknown; };
  loading ??= Promise.all([get("routes"), get("airports")]).then(([routes, airports]) => new Net(routes as RoutesFile, airports as AirportSpots, {}));
  loading.catch(() => { loading = undefined; });
  return loading;
};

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

export async function planesBetween(from: Town, to: Town): Promise<Planes | null> {
  if (!__FLIGHTS__) return null;
  const net = await load();
  const [a, b] = [airportsOf(net, from), airportsOf(net, to)];
  if (!a || !b || a.airports.some((x) => b.airports.includes(x)) || age(net.to) === "gone") return null;
  const legs = net.between(a, b).flatMap((p) => p.legs);
  return legs.length ? { n: legs.reduce((n, l) => n + l.n, 0), airlines: new Set(legs.map((l) => l.airline)).size, url: writeFlights({ ...START, from: a.code, to: b.code }) } : null;
}
