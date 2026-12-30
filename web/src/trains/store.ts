// The Trains side's state. Like the hotel side's in ../store.ts, and drawn by it.
import type { LinesFile, TownsFile } from "../../../shared/packed.ts";
import { getState, placeOf, placesNamed, redraw, set as setPage, visit, whenAddress, type MapProblem } from "../store.ts";
import type { SiteTracks } from "../../../shared/tracks.ts";
import { Tracks } from "../side/tracks.ts";
import { sideOf } from "../url.ts";
import { Net, type Destination, type Spot } from "./net.ts";
import { lostOf, type Lost } from "./page.ts";
import { buildTrainIndex, offersFor, sameTown, type Hit, type TrainIndex } from "./search.ts";
import { readTrains, START, writeTrains, type View } from "./view.ts";
import { weekday } from "./words.ts";

declare const __TRAINS__: string;
declare const __TRAIN_FILES__: string[];
/** Whether this build has the railways' own lines. */
declare const __TRACKS__: boolean;

export interface TrainState {
  net: Net | "loading" | "failed";
  /** Where the railways go, for the map. Undefined when that can't be had, and the lines are straight. */
  tracks: Tracks | "loading" | undefined;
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
let state: TrainState = { net: "loading", tracks: __TRACKS__ ? "loading" : undefined, view: readTrains(location.search), ...SHUT, tall: false, open: "", mapProblem: "" };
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
    // After the list, which never waits for it.
    if (!__TRACKS__ || state.tracks instanceof Tracks) return;
    get<SiteTracks>("tracks.json").then((file) => setTrains({ tracks: new Tracks(file, net.all) })).catch((error: unknown) => {
      console.warn(error);
      setTrains({ tracks: undefined });
    });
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

export const lostPlace = (net: Net, id: string): Lost | undefined => lostOf(net, placeOf(id));

/** What the search box offers: matches for what's typed, or somewhere to go from what's picked. */
export const offers = (): Hit[] => (state.net instanceof Net ? offersFor(state.net, index, state.query, state.view, placesNamed) : []);

/** The last answer, kept because the page asks again on every draw. */
let last: { net: Net; key: string; list: Destination[] } | undefined;
export function destinationsFrom(net: Net, from: Spot, company: string): Destination[] {
  const key = `${from.id} ${company}`;
  if (last?.net !== net || last.key !== key) last = { net, key, list: net.destinations(from, company) };
  return last.list;
}
export const isPhone = () => getState().phone;
