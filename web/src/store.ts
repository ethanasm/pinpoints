// The page's state and everything that changes it. The view re-renders whenever it changes, at
// once rather than later, so that a tap can still open the phone's keyboard.
import type { FeaturedPlace } from "../../shared/featured.ts";
import { areaId, type Box } from "../../shared/geo.ts";
import { Data, type Hotel, type Place } from "./data.ts";
import { matches, type Filters } from "./filter.ts";
import { buildIndex, search, type Index } from "./search.ts";
import type { ChainId } from "../../shared/chains.ts";
import { readView, sideOf, writeView, type Side } from "./url.ts";

declare const __FEATURED__: FeaturedPlace[];
declare const __FLIGHTS__: string;
declare const __TRAINS__: string;
/** Whether this build has flight or train data. Without it there is no such side to switch to. */
export const HAS_FLIGHTS = !!__FLIGHTS__;
export const HAS_TRAINS = !!__TRAINS__;
const HAS: Record<Side, boolean> = { hotels: true, flights: HAS_FLIGHTS, trains: HAS_TRAINS };
export const FEATURED = __FEATURED__;

export type Loaded = Hotel[] | "loading" | "failed";
export type MapProblem = "" | "tiles" | "map";
/** Whether the map has left the place on show: "far" is too much of the world to search. */
export type Away = "" | "near" | "far";

export interface State {
  phone: boolean;
  side: Side;
  data: Data | "loading" | "failed";
  /** Ids of the places picked, and the one on show. */
  places: string[];
  active: string;
  hotels: Record<string, Loaded>;
  filters: Filters;
  hotel: string;
  /** Hotels under one pin, when that pin is open. `back` keeps them while one is looked at. */
  group: Hotel[] | null;
  back: Hotel[] | null;
  menu: "" | "chain" | "brand";
  about: boolean;
  /** The place search: open, what's typed, and the highlighted row. */
  finding: boolean;
  query: string;
  row: number;
  /** On a phone, whether the list covers the map. */
  tall: boolean;
  mapProblem: MapProblem;
  away: Away;
  /** A place in the address wasn't found. */
  lost: boolean;
}

const narrow = window.matchMedia("(max-width: 759px)");
const NOTHING_OPEN = { hotel: "", group: null, back: null } as const;
const SEARCH_SHUT = { finding: false, query: "", row: -1 } as const;

let state: State = {
  phone: narrow.matches, side: "hotels", data: "loading", places: [], active: "", hotels: {}, filters: { chains: new Set(), brands: new Set() },
  ...NOTHING_OPEN, menu: "", about: false, ...SEARCH_SHUT, tall: false, mapProblem: "", away: "", lost: false,
};
let draw = () => {};
let index: Index = [];

export const getState = () => state;
export const redraw = () => draw();

/** What the other sides do when the address changes. Each sets its own once it has loaded. */
const onAddress: Partial<Record<Side, () => void>> = {};
export const whenAddress = (side: Side, work: () => void) => { onAddress[side] = work; };
/** Where each side was left, so that switching back returns to it. */
const left: Record<Side, string> = { hotels: "/", flights: "?fly", trains: "?train" };

export function set(patch: Partial<State>): void {
  const before = state;
  state = { ...state, ...patch };
  if (before.places !== state.places || before.active !== state.active || before.filters !== state.filters || before.hotel !== state.hotel) {
    const url = writeView({ places: state.places, active: state.active, chains: [...state.filters.chains], brands: [...state.filters.brands], hotel: state.hotel });
    // Back undoes adding or removing a place. It doesn't step through every tick and tap.
    if (before.places !== state.places) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  }
  draw();
}

/**
 * Puts the page where its address says. Back also shuts whatever is open. The list of places
 * arriving doesn't: someone may already be typing.
 */
function readAddress(back: boolean): void {
  const asked = sideOf(location.search);
  const side = HAS[asked] ? asked : "hotels";
  if (side !== "hotels") {
    state = { ...state, side, menu: "", ...SEARCH_SHUT, ...(back && { about: false }) };
    onAddress[side]?.();
    return draw();
  }
  const view = readView(location.search);
  const { data } = state;
  const known = data instanceof Data ? view.places.filter((id) => data.place(id)) : view.places;
  state = {
    ...state, side, ...NOTHING_OPEN, ...(back && { ...SEARCH_SHUT, menu: "", tall: false }), ...(!known.length && { mapProblem: "", away: "" }),
    places: known, active: known.includes(view.active) ? view.active : (known[0] ?? ""), hotel: view.hotel,
    filters: { chains: new Set(view.chains), brands: new Set(view.brands) }, lost: known.length < view.places.length,
  };
  loadHotels();
  draw();
}

export function start(render: () => void): void {
  draw = render;
  narrow.addEventListener("change", () => set({ phone: narrow.matches }));
  window.addEventListener("popstate", () => readAddress(true));
  readAddress(false);
  loadPlaces();
}

/** Goes to an address on any side, as a step that Back undoes. */
export function visit(url: string): void {
  left[state.side] = location.search || "/";
  history.pushState(null, "", url);
  readAddress(true);
}
export const switchTo = (side: State["side"]) => { if (side !== state.side) visit(left[side]); };
/** The hotel side, at one place. */
export const visitHotels = (place: string, chain: ChainId | "") => {
  focusNext = "list";
  visit(writeView({ places: [place], active: place, chains: chain ? [chain] : [], brands: [], hotel: "" }));
};

export function loadPlaces(): void {
  set({ data: "loading" });
  Data.load().then(
    (data) => {
      index = buildIndex(data.places);
      state = { ...state, data };
      readAddress(false);
    },
    () => set({ data: "failed" }),
  );
}

/** Downloads the hotels of every picked place that isn't here yet. */
export function loadHotels(retry = false): void {
  const { data } = state;
  if (!(data instanceof Data)) return;
  for (const id of state.places) {
    const place = data.place(id);
    const now = state.hotels[id];
    if (!place || (now && !(retry && now === "failed"))) continue;
    state = { ...state, hotels: { ...state.hotels, [id]: "loading" } };
    data.hotelsIn(place).then(
      (list) => set({ hotels: { ...state.hotels, [id]: list } }),
      () => set({ hotels: { ...state.hotels, [id]: "failed" } }),
    );
  }
}

/** What should take the focus once it is drawn, after something the person did. Read once. */
let focusNext: "" | "list" | "card" = "";
export function takesFocus(what: "list" | "card"): boolean {
  if (focusNext !== what) return false;
  focusNext = "";
  return true;
}

export function addPlace(id: string): void {
  focusNext = "list";
  const places = state.places.includes(id) ? state.places : [...state.places, id];
  set({ places, active: id, ...NOTHING_OPEN, ...SEARCH_SHUT, menu: "", tall: false, lost: false });
  loadHotels();
  draw();
}

/** Searches the part of the world on the map, in place of the place on show. */
export function searchHere(box: Box): void {
  focusNext = "list";
  const id = areaId(box);
  set({ places: [...new Set(state.places.map((p) => (p === state.active ? id : p)))], active: id, ...NOTHING_OPEN, lost: false, away: "" });
  loadHotels();
  draw();
}

export function dropPlace(id: string): void {
  const places = state.places.filter((p) => p !== id);
  if (!places.length) return goHome();
  set({ places, lost: false, active: state.active === id ? places[0]! : state.active, ...(state.active === id ? NOTHING_OPEN : {}) });
}

export function goHome(): void {
  set({ places: [], active: "", ...NOTHING_OPEN, ...SEARCH_SHUT, filters: { chains: new Set(), brands: new Set() }, menu: "", tall: false, lost: false, mapProblem: "", away: "" });
}

export const showPlace = (id: string) => set({ active: id, ...NOTHING_OPEN });
export const setFilters = (filters: Filters) => set({ filters, ...NOTHING_OPEN });
export const clearFilters = () => setFilters({ chains: new Set(), brands: new Set() });
export const closeCard = () => set(NOTHING_OPEN);
export function openHotel(h: Hotel, from: Hotel[] | null = null): void {
  focusNext = "card";
  set({ hotel: h.id, group: null, back: from, tall: false });
}
export function openGroup(group: Hotel[]): void {
  focusNext = "card";
  set({ hotel: "", group, back: null, tall: false });
}
export const openSearch = () => set({ finding: true, menu: "" });
export const shutSearch = () => set(SEARCH_SHUT);

export function placeOf(id: string): Place | undefined {
  const place = state.data instanceof Data ? state.data.place(id) : undefined;
  if (!place?.box) return place;
  const nth = state.places.filter((p) => p.startsWith("@")).indexOf(id);
  return nth > 0 ? { ...place, name: `${place.name} ${nth + 1}` } : place;
}

/** What the search box offers: matches for what's typed, or the featured places not picked yet. */
export function suggestions(): Place[] {
  if (state.query.trim()) return search(index, state.query);
  return FEATURED.flatMap((f) => (state.places.includes(f.id) ? [] : (placeOf(f.id) ?? [])));
}

/** The cities and countries that match, for the Trains side to say it has no trains there. */
export const placesNamed = (query: string): Place[] => search(index, query, 30).filter((p) => p.kind === "city" || p.kind === "country");

const listOf = (id: string): Hotel[] => {
  const list = state.hotels[id];
  return Array.isArray(list) ? list : [];
};

// These run on every render, so each remembers its last answer.
function remember<T>(work: () => T, inputs: () => unknown[]): () => T {
  let last: unknown[] | undefined;
  let answer: T;
  return () => {
    const now = inputs();
    if (!last || now.some((v, i) => v !== last![i]) || now.length !== last.length) [answer, last] = [work(), now];
    return answer;
  };
}

/** Every hotel in any picked place, once, though places can overlap. */
export const allHotels = remember(
  () => [...new Map(state.places.flatMap((id) => listOf(id).map((h) => [h.id, h] as const))).values()],
  () => [state.places, state.hotels],
);
/** The hotels in the place on show. */
export const placeHotels = () => state.hotels[state.active];
/** The ones that pass the filters. */
export const shownHotels = remember(
  () => listOf(state.active).filter((h) => matches(h, state.filters)),
  () => [state.active, state.hotels[state.active], state.filters],
);
export const countIn = (id: string) => listOf(id).filter((h) => matches(h, state.filters)).length;
export const selected = () => (state.hotel ? shownHotels().find((h) => h.id === state.hotel) : undefined);
