// Explore's state. The flights are the Flights side's own, and this adds flight times, alliances and typical weather.
import { Climate, type ClimateFile, type ClimateIndex } from "../../../shared/climate.ts";
import type { FiltersFile, RoutesFile } from "../../../shared/packed.ts";
import { Extra } from "../flights/explore.ts";
import { Net } from "../flights/net.ts";
import { buildFlightIndex, searchFlights, spotHit, type FlightIndex } from "../flights/search.ts";
import { getFlights, loadFlights } from "../flights/store.ts";
import { START as NO_FLIGHTS } from "../flights/view.ts";
import { answer, type Found } from "../shell/finds.ts";
import { focusSoon, getState, redraw, visit, whenAddress } from "../store.ts";
import { sideOf } from "../url.ts";
import { settled, spotsOf, type Know, type Unit } from "./page.ts";
import { overlap } from "../flights/net.ts";
import { MOST_PLACES, readExplore, START, writeExplore, type View } from "./view.ts";

declare const __FLIGHTS__: string;

export interface ExploreState {
  view: View;
  menu: "" | "time" | "chain" | "month" | "more";
  unit: Unit;
  more: { extra: Extra; climate: Climate } | null;
}

const here = () => sideOf(location.search) === "explore";
let state: ExploreState = { view: here() ? readExplore(location.search) : START, menu: "", unit: /-(US|LR|KY|BS|BZ|PW|FM|MH)\b/i.test(navigator.language) ? "F" : "C", more: null };
export const getExplore = () => state;
export function setExplore(patch: Partial<ExploreState>): void {
  state = { ...state, ...patch };
  redraw();
}

/** Whether to show all of what needs Pro. The server marks the page of someone without it. */
export const hasPro = () => document.documentElement.dataset["free"] === undefined;
/** They were signed in, and whether they pay couldn't be checked. Nothing is sold to them. */
export const unsure = () => document.documentElement.dataset["unchecked"] !== undefined;

async function get<T>(path: string): Promise<T> {
  // What only filters need must not hold up the rest for long.
  const response = await fetch(path, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`${response.status} for ${path}`);
  return (await response.json()) as T;
}
/** Each is null by itself when it doesn't come, and then its filters aren't offered. */
const orNull = <T>(file: Promise<T>) => file.catch((error: unknown) => { console.warn(error); return null; });

async function load(): Promise<void> {
  const [routes, filters, climate] = await Promise.all([
    orNull(get<RoutesFile>(`${__FLIGHTS__}/routes.json`)), orNull(get<FiltersFile>(`${__FLIGHTS__}/filters.json`)),
    orNull(get<ClimateIndex>("/data/climate.json").then(({ path }) => get<ClimateFile>(path))),
  ]);
  setExplore({ more: { extra: new Extra(routes ?? { codes: [], airlines: [], routes: [] }, routes && filters), climate: new Climate(climate) } });
}

/** Everything that didn't come. */
export function retry(): void {
  if (!(getFlights().net instanceof Net)) loadFlights();
  if (state.more && (!state.more.extra.times || !state.more.climate.there)) { setExplore({ more: null }); void load(); }
}
/** Puts the address right once the airports are known: one that isn't there, or is part of the other, is no second place. */
export function settle(net: Net): void {
  const view = settled(net, state.view);
  if (view === state.view || !here()) return;
  history.replaceState(history.state, "", writeExplore(view));
  setExplore({ view });
}

let index: { net: Net; list: FlightIndex } | undefined;
/** Everything it needs, or how far along that is. */
export function known(): Know | "loading" | "failed" {
  const { net } = getFlights();
  return !(net instanceof Net) ? net : state.more ? { net, ...state.more } : "loading";
}

function find(net: Net, query: string): Found[] {
  if (index?.net !== net) index = { net, list: buildFlightIndex(net) };
  const { adding } = getState();
  const hits = query.trim() ? searchFlights(net, index.list, query, NO_FLIGHTS, 20).filter((h) => h.kind === "airport") : EXAMPLES.flatMap((code) => net.spot(code) ?? []).map((spot) => spotHit(net, spot, ""));
  const beside = adding ? spotsOf(net, state.view) : [];
  return hits.filter((h) => !beside.some((spot) => overlap(spot, net.spot(h.go.from)!))).map((h) => ({ kind: "airport", title: h.title, sub: h.sub, right: h.right, go: () => setFrom(h.go.from, adding) }));
}
export const EXAMPLES = ["SFO", "NYC", "ORD", "LON"];

whenAddress("explore", () => { state = { ...state, menu: "", view: readExplore(location.search) }; });
answer("explore", { status: () => { const { net } = getFlights(); return net instanceof Net ? "ready" : net; }, retry, find: (query) => { const { net } = getFlights(); return net instanceof Net ? find(net, query) : []; } });
void load();

/** A step that Back undoes. */
export function go(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  if (here() && writeExplore(view) === writeExplore(state.view)) return setExplore({ menu: "" });
  focusSoon(view.to ? "card" : "list");
  visit(writeExplore(view));
}
/** A change of a filter, which Back doesn't step through. A place that is open shuts, since it may no longer fit. */
export function tweak(patch: Partial<View>): void {
  const view = { ...state.view, to: "", ...patch };
  history.replaceState(null, "", writeExplore(view));
  setExplore({ view });
}
/** The filters stay. One who leaves from somewhere else still wants the same. */
function setFrom(code: string, beside: boolean): void {
  const { from } = state.view;
  go({ to: "", from: beside ? [...from, code].slice(-MOST_PLACES) : [code, ...from.slice(1).filter((c) => c !== code)] });
}
export const goStart = () => go(START);
