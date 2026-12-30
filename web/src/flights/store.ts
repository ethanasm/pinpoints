// The Flights side's state. Like the hotel side's in ../store.ts, and drawn by it.
import type { AirportSpots, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { redraw, set as setPage, visit, whenAddress, type MapProblem } from "../store.ts";
import { Net, overlap, type Destination, type Spot } from "./net.ts";
import { airlineHit, buildFlightIndex, busiest, routeHit, searchFlights, spotHit, type FlightIndex, type Hit } from "./search.ts";
import { sideOf } from "../url.ts";
import { readFlights, START, writeFlights, type View } from "./view.ts";

declare const __FLIGHTS__: string;

export interface FlightState {
  net: Net | "loading" | "failed";
  view: View;
  finding: boolean;
  query: string;
  row: number;
  menu: "" | "airline" | "from" | "chain";
  /** On a phone, whether the list covers the map. */
  tall: boolean;
  mapProblem: MapProblem;
}

const SHUT = { finding: false, query: "", row: -1, menu: "" } as const;
let state: FlightState = { net: "loading", view: readFlights(location.search), ...SHUT, tall: false, mapProblem: "" };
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
      setFlights({ net, view: sideOf(location.search) === "flights" ? settle(net, state.view) : state.view });
    },
  ).catch((error: unknown) => {
    console.warn(error);
    setFlights({ net: "failed" });
  });
}

whenAddress("flights", () => { state = { ...state, ...SHUT, view: settle(state.net, readFlights(location.search)), tall: false }; });
loadFlights();

/** Whether the list's heading should take the focus once it is drawn, after a move. Read once. */
let focusNext = false;
export function takesFocus(): boolean {
  const now = focusNext;
  focusNext = false;
  return now;
}

export function go(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  if (writeFlights(view) === writeFlights(state.view)) return setFlights(SHUT);
  focusNext = true;
  visit(writeFlights(view));
}
/** Changes that Back doesn't step through. */
export function tweak(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  history.replaceState(null, "", writeFlights(view));
  setFlights({ view });
}
export const goStart = () => go(START);
export const openFind = () => setFlights({ finding: true, menu: "" });
export const shutFind = () => setFlights({ finding: false, query: "", row: -1 });
export const openAbout = () => setPage({ about: true });

/** What the search box offers: matches for what's typed, or somewhere to go from what's picked. */
export function offers(): Hit[] {
  const { net, query, view } = state;
  if (!(net instanceof Net)) return [];
  if (query.trim()) return searchFlights(net, index, query, view);
  const from = net.spot(view.from);
  if (from) return busiest(net, from, view.chain, 6);
  return examples(net).filter((hit) => hit.go.airline !== view.airline || !view.airline);
}

/** One of each, to show what can be searched. */
export function examples(net: Net): Hit[] {
  const [sfo, tokyo, united] = [net.spot("SFO"), net.spot("TYO"), net.airlines.get("UAL")];
  return [...(united ? [airlineHit(net, united, "")] : []), ...(sfo ? [spotHit(net, sfo, "")] : []), ...(sfo && tokyo ? [routeHit(net, sfo, tokyo, "")] : [])];
}

/** The last answer, kept because the page asks again on every draw. */
let last: { net: Net; key: string; list: Destination[] } | undefined;
export function destinationsFrom(net: Net, from: Spot, airline: string): Destination[] {
  const key = `${from.code} ${airline}`;
  if (last?.net !== net || last.key !== key) last = { net, key, list: net.destinations(from, airline) };
  return last.list;
}
