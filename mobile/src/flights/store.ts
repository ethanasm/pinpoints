// The flights, read from the phone when their tab is first opened.
import type { useRouter } from "expo-router";
import { Climate, type ClimateFile } from "../../../shared/climate.ts";
import type { AirportSpots, FiltersFile, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { Extra } from "../../../web/src/flights/explore.ts";
import { Net } from "../../../web/src/flights/net.ts";
import { buildFlightIndex, type FlightIndex } from "../../../web/src/flights/search.ts";
import { readFlights, writeFlights, type View } from "../../../web/src/flights/view.ts";
import { breath } from "../pause.ts";
import { age } from "../../../web/src/flights/words.ts";
import { source } from "../source.ts";

export interface FlightData {
  net: Net;
  index: FlightIndex;
  /** What only Explore needs: flight times, alliances and typical weather. An older copy can be without, and then Explore doesn't offer them. */
  extra: Extra;
  climate: Climate;
}

export const flightSource = source("flights", async (pack): Promise<FlightData> => {
  const get = <T,>(name: string): T => {
    const text = pack.read(name);
    if (text === null) throw new Error(`No ${name}`);
    return JSON.parse(text) as T;
  };
  await breath();
  const maybe = <T,>(name: string): T | null => {
    try { return get<T>(name); } catch (error) { console.warn(error); return null; }
  };
  const routes = get<RoutesFile>("routes.json");
  const net = new Net(routes, get<AirportSpots>("airports.json"), get<NearFile>("near.json"));
  await breath();
  const index = buildFlightIndex(net);
  await breath();
  const extra = new Extra(routes, maybe<FiltersFile>("filters.json"));
  await breath();
  return { net, index, extra, climate: new Climate(maybe<ClimateFile>("climate.json")) };
}, ({ net }) => age(net.to) === "gone");

/** What a screen shows is in its address, written as on the site. */
export const viewOf = (at: string | undefined): View => readFlights(at ?? "");
const show = "/flights/show" as const;
export const showing = (view: View) => ({ pathname: show, params: { at: writeFlights(view) } });
/**
 * From another tab, with the start screen under it to go back to. In two steps, so that it is always a new screen: when Expo Router
 * changes tab and address at once, it puts the first address back each time that screen comes into view.
 */
export function openFlights(router: ReturnType<typeof useRouter>, at: string): void {
  router.dismissTo("/flights");
  router.push({ pathname: show, params: { at } });
}
