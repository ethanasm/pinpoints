// The flights, read from the phone when their tab is first opened.
import type { AirportSpots, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { Net } from "../../../web/src/flights/net.ts";
import { buildFlightIndex, type FlightIndex } from "../../../web/src/flights/search.ts";
import { readFlights, writeFlights, type View } from "../../../web/src/flights/view.ts";
import { age } from "../../../web/src/flights/words.ts";
import { source } from "../source.ts";

export interface FlightData {
  net: Net;
  index: FlightIndex;
}

/** Lets the screen draw in between. */
const breath = () => new Promise((done) => setTimeout(done, 30));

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
export const showing = (view: View) => ({ pathname: "/flights/show" as const, params: { at: writeFlights(view) } });
