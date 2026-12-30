// The Trains side's state. Like the hotel side's in ../store.ts, and drawn by it.
import type { LinesFile, TownsFile } from "../../../shared/packed.ts";
import { getState, placeOf, placesNamed, redraw, set as setPage, visit, whenAddress, type MapProblem } from "../store.ts";
import { sideOf } from "../url.ts";
import { countryName, Net, type Destination, type Spot } from "./net.ts";
import { buildTrainIndex, busiest, companyHit, routeHit, sameTown, searchTrains, serviceHit, spotHit, type Hit, type TrainIndex } from "./search.ts";
import { servicesOf } from "./service.ts";
import { readTrains, START, writeTrains, type View } from "./view.ts";
import { weekday } from "./words.ts";

declare const __TRAINS__: string;
declare const __TRAIN_FILES__: string[];

export interface TrainState {
  net: Net | "loading" | "failed";
  view: View;
  finding: boolean;
  query: string;
  row: number;
  menu: "" | "company" | "from" | "line" | "chain";
  /** On a phone, whether the list covers the map. */
  tall: boolean;
  /** The train whose stops are listed. */
  open: string;
  mapProblem: MapProblem;
}

const SHUT = { finding: false, query: "", row: -1, menu: "" } as const;
let state: TrainState = { net: "loading", view: readTrains(location.search), ...SHUT, tall: false, open: "", mapProblem: "" };
let index: TrainIndex = [];

/** Two stations of one town are no route, so only the first is kept, in the address too. */
function settle(net: TrainState["net"], view: View): View {
  const [from, to] = net instanceof Net ? [net.spot(view.from), net.spot(view.to)] : [];
  if (!from || !to || !sameTown(from, to)) return view;
  const kept = { ...view, to: "" };
  history.replaceState(history.state, "", writeTrains(kept));
  return kept;
}

export const getTrains = () => state;
export function setTrains(patch: Partial<TrainState>): void {
  state = { ...state, ...patch };
  redraw();
}

async function get<T>(name: string): Promise<T> {
  const response = await fetch(`${__TRAINS__}/${name}`);
  if (!response.ok) throw new Error(`${response.status} for ${name}`);
  return (await response.json()) as T;
}

export function loadTrains(): void {
  setTrains({ net: "loading" });
  Promise.all([get<TownsFile>("towns.json"), ...__TRAIN_FILES__.map((name) => get<LinesFile>(name))]).then(([towns, ...files]) => {
    const net = new Net(towns, files, new Date().toISOString().slice(0, 10));
    index = buildTrainIndex(net);
    // Someone may have gone to another side while this was loading, and that address isn't ours to change.
    setTrains({ net, view: sideOf(location.search) === "trains" ? settle(net, state.view) : state.view });
  }).catch((error: unknown) => {
    console.warn(error);
    setTrains({ net: "failed" });
  });
}

whenAddress("trains", () => { state = { ...state, ...SHUT, view: settle(state.net, readTrains(location.search)), tall: false, open: "" }; });
loadTrains();

/** Whether the list's heading should take the focus once it is drawn, after a move. Read once. */
let focusNext = false;
export function takesFocus(): boolean {
  const now = focusNext;
  focusNext = false;
  return now;
}

export function go(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  if (writeTrains(view) === writeTrains(state.view)) return setTrains(SHUT);
  focusNext = true;
  visit(writeTrains(view));
}
/** Changes that Back doesn't step through. */
export function tweak(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  history.replaceState(null, "", writeTrains(view));
  setTrains({ view, open: "" });
}
export const goStart = () => go(START);
export const openFind = () => setTrains({ finding: true, menu: "" });
export const shutFind = () => setTrains({ finding: false, query: "", row: -1 });
export const openAbout = () => setPage({ about: true });
/** The weekday on show, 0 for Monday. */
export const dayShown = () => (state.view.day < 0 ? weekday() : state.view.day);

/** A place with no trains here, told apart by whether its country's timetables are all here, so that it has none. */
export interface Lost { id: string; name: string; country: string; cc: string; whole: boolean }
export function lostPlace(net: Net, id: string): Lost | undefined {
  const place = placeOf(id);
  if (!place || place.box) return undefined;
  const country = place.kind === "country" ? place.name : place.where.split(", ").at(-1)!;
  const cc = [...net.covered, ...net.stale].find((cc) => countryName(cc) === country) ?? "";
  return { id, name: place.name, country, cc, whole: net.everyPlace(cc) };
}

/** Cities and countries without trains here, so that a search for one gets an answer. */
function missing(net: Net, query: string, found: Hit[]): Hit[] {
  if (found.some((h) => h.kind !== "route" && h.title.toLowerCase() === query.trim().toLowerCase())) return [];
  const named = new Set([...net.towns.values()].map((t) => `${t.name} ${t.country}`));
  return placesNamed(query.replace(/^.*\bto\s+/i, "")).flatMap((p): Hit[] => {
    const lost = lostPlace(net, p.id)!;
    if (named.has(`${lost.name} ${lost.country}`) || (p.kind === "country" && net.covered.has(lost.cc))) return [];
    return [{ kind: "missing", title: p.name, sub: p.where || "Country", right: lost.whole ? "No long-distance trains" : net.stale.has(lost.cc) ? "Out of date" : "No train data yet", go: { ...START, from: p.id } }];
  }).slice(0, found.length > 3 ? 1 : 3);
}

/** What the search box offers: matches for what's typed, or somewhere to go from what's picked. */
export function offers(): Hit[] {
  const { net, query, view } = state;
  if (!(net instanceof Net)) return [];
  if (query.trim()) {
    const found = searchTrains(net, index, query, view);
    return [...found.slice(0, 7), ...missing(net, query, found)];
  }
  const from = net.spot(view.from);
  if (from) return busiest(net, from, view.chain, 6);
  return examples(net).filter((hit) => hit.go.company !== view.company || !view.company);
}

/** One of each, to show what can be searched. */
export function examples(net: Net): Hit[] {
  const [amtrak, paris, lyon] = [net.companies.get("amtrak"), net.spot("paris-fr"), net.spot("lyon-fr")];
  const known = servicesOf(net, "amtrak");
  const train = known.find((s) => s.id === "coast-starlight") ?? known.find((s) => s.id === "california-zephyr");
  return [...(train ? [serviceHit(train, "")] : []), ...(amtrak ? [companyHit(net, amtrak, "")] : []), ...(paris ? [spotHit(net, paris, "")] : []), ...(paris && lyon ? [routeHit(net, paris, lyon, "")] : [])];
}

/** The last answer, kept because the page asks again on every draw. */
let last: { net: Net; key: string; list: Destination[] } | undefined;
export function destinationsFrom(net: Net, from: Spot, company: string): Destination[] {
  const key = `${from.id} ${company}`;
  if (last?.net !== net || last.key !== key) last = { net, key, list: net.destinations(from, company) };
  return last.list;
}
export const isPhone = () => getState().phone;
