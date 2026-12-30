// The flights, read from the phone when their tab is first opened.
import type { useRouter } from "expo-router";
import type { AirportSpots, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { Net } from "../../../web/src/flights/net.ts";
import { buildFlightIndex, type FlightIndex } from "../../../web/src/flights/search.ts";
import { readFlights, writeFlights, type View } from "../../../web/src/flights/view.ts";
import { breath } from "../pause.ts";
import { age } from "../../../web/src/flights/words.ts";
import { source } from "../source.ts";

export interface FlightData {
  net: Net;
  index: FlightIndex;
}

export const flightSource = source("flights", async (pack): Promise<FlightData> => {
  const get = <T,>(name: string): T => {
    const text = pack.read(name);
    if (text === null) throw new Error(`No ${name}`);
    return JSON.parse(text) as T;
  };
  await breath();
  const net = new Net(get<RoutesFile>("routes.json"), get<AirportSpots>("airports.json"), get<NearFile>("near.json"));
  await breath();
  return { net, index: buildFlightIndex(net) };
}, ({ net }) => age(net.to) === "gone");

/** What a screen shows is in its address, written as on the site. */
export const viewOf = (at: string | undefined): View => readFlights(at ?? "");
const show = "/flights/show" as const;
export const showing = (view: View) => ({ pathname: show, params: { at: writeFlights(view) } });
/** From another tab, with the start screen under it to go back to. */
export const openFlights = (router: ReturnType<typeof useRouter>, at: string) => router.navigate({ pathname: show, params: { at } }, { withAnchor: true });
