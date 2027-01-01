// The Trains side's state. Like the hotel side's in ../store.ts, and drawn by it.
import type { LinesFile, TownsFile } from "../../../shared/packed.ts";
import { answer } from "../shell/finds.ts";
import { focusSoon, getState, placeOf, placesNamed, redraw, rewrite, visit, whenAddress } from "../store.ts";
import type { SiteTracks } from "../../../shared/tracks.ts";
import { Tracks } from "../side/tracks.ts";
import { sideOf } from "../url.ts";
import { Net, type Destination, type Spot } from "./net.ts";
import { lostOf, type Lost } from "./page.ts";
import { buildTrainIndex, offersFor, sameTown, type TrainIndex } from "./search.ts";
import { readTrains, START, writeTrains, type View } from "./view.ts";
import { weekday } from "./words.ts";

declare const __TRAINS__: string;
declare const __TRAIN_FILES__: string[];
/** Whether this build has the railways' own lines. */
declare const __TRACKS__: string;

export interface TrainState {
  net: Net | "loading" | "failed";
  /** Where the railways go, for the map. Undefined when that can't be had, and the lines are straight. */
  tracks: Tracks | "loading" | undefined;
  view: View;
  menu: "" | "company" | "chain";
  /** The train whose stops are listed. */
  open: string;
}

let state: TrainState = { net: "loading", tracks: __TRACKS__ ? "loading" : undefined, view: readTrains(location.search), menu: "", open: "" };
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

let asked = false;
/** Gets the railways for the map, once somebody is on this side: the search asks for the trains alone. After the list, which never waits for it. */
export function loadTracks(): void {
  const { net } = state;
  if (!__TRACKS__ || asked || !(net instanceof Net)) return;
  asked = true;
  get<SiteTracks>(__TRACKS__).then((file) => setTrains({ tracks: new Tracks(file, net.all) })).catch((error: unknown) => {
    console.warn(error);
    setTrains({ tracks: undefined });
  });
}

whenAddress("trains", () => { state = { ...state, menu: "", view: settle(state.net, readTrains(location.search)), open: "" }; });
loadTrains();

/** Goes to a page, and puts the focus on its card if that is what opens, or on its list. */
export function go(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  if (getState().side === "trains" && writeTrains(view) === writeTrains(state.view)) return setTrains({ menu: "" });
  focusSoon(view.to ? "card" : "list");
  visit(writeTrains(view));
}
/** Changes that Back doesn't step through. */
export function tweak(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  const { from, to, company, line } = state.view;
  rewrite(writeTrains(view), view.from === from && view.to === to && view.company === company && view.line === line);
  setTrains({ view, open: "" });
}
export const goStart = () => go(START);
/** The weekday on show, 0 for Monday. */
export const dayShown = () => (state.view.day < 0 ? weekday() : state.view.day);

export const lostPlace = (net: Net, id: string): Lost | undefined => lostOf(net, placeOf(id));

/** The most rows in the search: ../shell/finds.ts shows no more. */
const MOST = 6;
answer("trains", {
  status: () => (state.net instanceof Net ? "ready" : state.net),
  retry: loadTrains,
  find(query) {
    const { net, view } = state;
    if (!(net instanceof Net)) return [];
    const here = getState().side === "trains";
    // What is picked here says nothing about a search from another side, where a place without trains is no answer either.
    const hits = offersFor(net, index, query, here ? view : START, here ? placesNamed : () => []);
    const none = hits.filter((h) => h.kind === "missing");
    return [...hits.filter((h) => h.kind !== "missing").slice(0, MOST - none.length), ...none].map(({ go: to, ...hit }) => ({ ...hit, go: () => go(to) }));
  },
});

/** The last answer, kept because the page asks again on every draw. */
let last: { net: Net; key: string; list: Destination[] } | undefined;
export function destinationsFrom(net: Net, from: Spot, company: string): Destination[] {
  const key = `${from.id} ${company}`;
  if (last?.net !== net || last.key !== key) last = { net, key, list: net.destinations(from, company) };
  return last.list;
}
