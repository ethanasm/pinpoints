// The nonstop flights between two towns, to show beside the train. Loaded only for a route, and the train never waits for it.
import type { AirportSpots, RoutesFile } from "../../../shared/packed.ts";
import { Net } from "../flights/net.ts";
import { planesIn, type Planes } from "./beside.ts";
import type { Town } from "./net.ts";

declare const __FLIGHTS__: string;

let loading: Promise<Net> | undefined;
const load = (): Promise<Net> => {
  const get = async (name: string) => { const r = await fetch(`${__FLIGHTS__}/${name}.json`); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as unknown; };
  loading ??= Promise.all([get("routes"), get("airports")]).then(([routes, airports]) => new Net(routes as RoutesFile, airports as AirportSpots, {}));
  loading.catch(() => { loading = undefined; });
  return loading;
};

export async function planesBetween(from: Town, to: Town): Promise<Planes | null> {
  return __FLIGHTS__ ? planesIn(await load(), from, to) : null;
}
