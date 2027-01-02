// Where someone leaves from: what the search offers, and what picking it asks for. Pure functions.
import { spotsOf } from "../../../web/src/explore/page.ts";
import { EXAMPLES, MOST_PLACES, type View } from "../../../web/src/explore/view.ts";
import { overlap, type Net } from "../../../web/src/flights/net.ts";
import { searchFlights, spotHit, type FlightIndex, type Hit } from "../../../web/src/flights/search.ts";
import { START as NO_FLIGHTS } from "../../../web/src/flights/view.ts";

export interface Offer extends Hit {
  /** It is a place to leave from already, or shares an airport with one. */
  there: boolean;
}

/** `view` is what the search adds to. */
export function offers(net: Net, index: FlightIndex, query: string, view: View): Offer[] {
  const hits = query.trim() ? searchFlights(net, index, query, NO_FLIGHTS, 20).filter((hit) => hit.kind === "airport") : EXAMPLES.flatMap((code) => net.spot(code) ?? []).map((spot) => spotHit(net, spot, ""));
  const from = spotsOf(net, view);
  // Without how many places: that counts each airport, and the list that follows a city once.
  return hits.map((hit) => {
    const has = from.find((spot) => overlap(spot, net.spot(hit.go.from)!));
    // JFK is already there with New York, and says so.
    const sub = has && has.code !== hit.go.from ? `${hit.sub}. ${has.airports.length > 1 ? "Part of" : "Includes"} ${has.label}` : hit.sub;
    return { ...hit, sub, there: !!has, right: has ? "Added" : net.legs(net.spot(hit.go.from)!).length ? "" : hit.right };
  });
}

/** The filters stay: one who leaves from somewhere else still wants the same. With two places already, the second makes way. */
export const addFrom = (view: View, code: string): View => ({ ...view, to: "", from: [...view.from.slice(0, MOST_PLACES - 1), code] });
export const dropFrom = (view: View, code: string): View => ({ ...view, to: "", from: view.from.filter((f) => f !== code) });
