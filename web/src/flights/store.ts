// The Flights side's state. Like the hotel side's in ../store.ts, and drawn by it. What all sides share, such as the search, is kept there.
import type { AirportSpots, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { answer } from "../shell/finds.ts";
import { focusSoon, getState, redraw, rewrite, visit, whenAddress } from "../store.ts";
import { sideOf, type Side } from "../url.ts";
import { Net, overlap, type Destination, type Spot } from "./net.ts";
import { buildFlightIndex, offersFor, type FlightIndex } from "./search.ts";
import { readFlights, START, writeFlights, type View } from "./view.ts";

declare const __FLIGHTS__: string;

export interface FlightState {
  net: Net | "loading" | "failed";
  view: View;
  menu: "" | "airline" | "from" | "chain";
}

const here = () => sideOf(location.search) === "flights";
let state: FlightState = { net: "loading", view: here() ? readFlights(location.search) : START, menu: "" };
let index: FlightIndex = [];

/** A city and one of its own airports are no route, so only the first is kept, in the address too. */
function settle(net: FlightState["net"], view: View): View {
  const [from, to] = net instanceof Net ? [net.spot(view.from), net.spot(view.to)] : [];
  if (!from || !to || !overlap(from, to)) return view;
  const kept = { ...view, to: "" };
  history.replaceState(history.state, "", writeFlights(kept));
  return kept;
}

export const getFlights = () => state;
export function setFlights(patch: Partial<FlightState>): void {
  state = { ...state, ...patch };
  redraw();
}

async function get<T>(name: string): Promise<T> {
  const response = await fetch(`${__FLIGHTS__}/${name}.json`);
  if (!response.ok) throw new Error(`${response.status} for ${name}`);
  return (await response.json()) as T;
}

export function loadFlights(): void {
  setFlights({ net: "loading" });
  Promise.all([get<RoutesFile>("routes"), get<AirportSpots>("airports"), get<NearFile>("near")]).then(
    ([routes, airports, near]) => {
      const net = new Net(routes, airports, near);
      index = buildFlightIndex(net);
      // Someone may have gone back to the hotels while this was loading, and that address isn't ours to change.
      setFlights({ net, view: here() ? settle(net, state.view) : state.view });
    },
  ).catch((error: unknown) => {
    console.warn(error);
    setFlights({ net: "failed" });
  });
}

whenAddress("flights", () => { state = { ...state, menu: "", view: settle(state.net, readFlights(location.search)) }; });
answer("flights", {
  status: () => (state.net instanceof Net ? "ready" : state.net),
  retry: loadFlights,
  // From another side, what was left open here says nothing about where someone wants to go.
  find: (query) => (state.net instanceof Net ? offersFor(state.net, index, query, getState().side === "flights" ? state.view : START).map((hit) => ({ ...hit, go: () => go(hit.go) })) : []),
});
loadFlights();

export function go(patch: Partial<View>, from: Side | null = null): void {
  const view = { ...state.view, ...patch };
  if (here() && writeFlights(view) === writeFlights(state.view)) return setFlights({ menu: "" });
  focusSoon(view.to ? "card" : "list");
  visit(writeFlights(view), from);
}
/** Changes that Back doesn't step through. */
export function tweak(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  rewrite(writeFlights(view), view.from === state.view.from && view.to === state.view.to && view.airline === state.view.airline);
  setFlights({ view });
}
export const goStart = () => go(START);

/** The last answer, kept because the page asks again on every draw. */
let last: { net: Net; key: string; list: Destination[] } | undefined;
export function destinationsFrom(net: Net, from: Spot, airline: string): Destination[] {
  const key = `${from.code} ${airline}`;
  if (last?.net !== net || last.key !== key) last = { net, key, list: net.destinations(from, airline) };
  return last.list;
}
