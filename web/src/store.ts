// The page's state and everything that changes it. The view re-renders whenever it changes, at
// once rather than later, so that a tap can still open the phone's keyboard.
import type { FeaturedPlace } from "../../shared/featured.ts";
import { areaId, type Box } from "../../shared/geo.ts";
import { Data, type Hotel, type Place } from "./data.ts";
import { matches, type Filters } from "./filter.ts";
import { age } from "./flights/words.ts";
import { buildIndex, search, type Index } from "./search.ts";
import type { ChainId } from "../../shared/chains.ts";
import { asksNothing, readView, sideOf, writeView, type Side } from "./url.ts";

declare const __FEATURED__: FeaturedPlace[];
declare const __FLIGHTS__: string;
/** The last day they are from. */
declare const __FLIGHTS_TO__: string;
declare const __TRAINS__: string;
declare const __NEXT__: boolean;
declare const __SAVED__: boolean;
/** Whether this build has flight or train data. Without it there is no such side to switch to. */
export const HAS_FLIGHTS = !!__FLIGHTS__;
export const HAS_TRAINS = !!__TRAINS__;
/** Explore is built on the flights, and only in the new look. */
export const HAS_EXPLORE = __NEXT__ && HAS_FLIGHTS;
/** Keeping things in this browser, which has to be in the privacy policy first. */
export const HAS_SAVED = __SAVED__;
const HAS: Record<Side, boolean> = { explore: HAS_EXPLORE, hotels: true, flights: HAS_FLIGHTS, trains: HAS_TRAINS, saved: HAS_SAVED };
/** An address that asks for nothing is Explore's, unless the flights are too old for it to have an answer. */
const EXPLORE_FIRST = HAS_EXPLORE && age(__FLIGHTS_TO__) !== "gone";
/** Where the hotels' start is. */
const HOTELS = EXPLORE_FIRST ? "?hotels" : "/";
export const FEATURED = __FEATURED__;

export type Loaded = Hotel[] | "loading" | "failed";
export type MapProblem = "" | "tiles" | "map";
export type Theme = "light" | "dark";
/** How much of a phone the list or the card takes. */
export type Sheet = "peek" | "half" | "full";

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
  /** The one search, for all three sides: open, what's typed, and the highlighted row. */
  finding: boolean;
  query: string;
  row: number;
  /** Whether the next place picked goes beside the ones there, rather than in place of the one on show. */
  adding: boolean;
  sheet: Sheet;
  theme: Theme;
  mapProblem: MapProblem;
  /** The person has moved the map since the place was shown, and the list goes with it. `was` is that place, to go back to. */
  followed: boolean;
  was: string;
  /** The map shows too much of the world to list. */
  far: boolean;
  /** The part of the world on the map whose hotels didn't arrive. The list is still the one from before. */
  stuck: Box | null;
  /** A place in the address wasn't found. */
  lost: boolean;
}

/** Phones upright, and windows as narrow as one. A phone on its side has the panel beside the map, like a computer. */
// In the new look a tablet held upright is one of them: two panels would leave no room for the map.
const narrow = window.matchMedia(`(max-width: 479px), (max-width: 759px) and (min-height: 501px)${__NEXT__ ? ", (max-width: 999px) and (min-height: 760px) and (orientation: portrait)" : ""}`);
const night = window.matchMedia("(prefers-color-scheme: dark)");
const THEME = "pinpoints-theme";
function savedTheme(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null;
  }
}
const NOTHING_OPEN = { hotel: "", group: null, back: null } as const;
const SEARCH_SHUT = { finding: false, query: "", row: -1, adding: false } as const;
const AT_PLACE = { followed: false, was: "", far: false, stuck: null } as const;

let state: State = {
  phone: narrow.matches, side: "hotels", data: "loading", places: [], active: "", hotels: {}, filters: { chains: new Set(), brands: new Set() },
  ...NOTHING_OPEN, menu: "", about: false, ...SEARCH_SHUT, sheet: "half", theme: savedTheme() ?? (night.matches ? "dark" : "light"), mapProblem: "", ...AT_PLACE, lost: false,
};
let draw = () => {};
let index: Index = [];

export const getState = () => state;
export const redraw = () => draw();

/** What the other sides do when the address changes. Each sets its own once it has loaded. */
const onAddress: Partial<Record<Side, () => void>> = {};
export const whenAddress = (side: Side, work: () => void) => { onAddress[side] = work; };
/** Where each side was left, so that switching back returns to it. */
const left: Record<Side, string> = { explore: "?explore", hotels: HOTELS, flights: "?fly", trains: "?train", saved: "?saved" };

/** `quiet` changes the address without a step for Back. */
export function set(patch: Partial<State>, quiet = false): void {
  const before = state;
  state = { ...state, ...patch };
  if (before.places !== state.places || before.active !== state.active || before.filters !== state.filters || before.hotel !== state.hotel) {
    const view = writeView({ places: state.places, active: state.active, chains: [...state.filters.chains], brands: [...state.filters.brands], hotel: state.hotel });
    const url = view === "/" ? HOTELS : view;
    // Back undoes adding or removing a place. It doesn't step through every tick and tap.
    if (before.places !== state.places && !quiet) history.pushState(null, "", url);
    else rewrite(url, before.hotel === state.hotel);
  }
  draw();
}

/**
 * Puts the page where its address says. Back also shuts whatever is open. The list of places
 * arriving doesn't: someone may already be typing.
 */
function readAddress(back: boolean, sheet: Sheet = "half"): void {
  const asked = EXPLORE_FIRST && asksNothing(location.search) ? "explore" : sideOf(location.search);
  const side = HAS[asked] ? asked : "hotels";
  if (side !== "hotels") {
    state = { ...state, side, menu: "", ...(back && { ...SEARCH_SHUT, about: false, sheet }) };
    onAddress[side]?.();
    return draw();
  }
  // What the map was still waiting for belongs to where it was.
  moves++;
  const view = readView(location.search);
  const { data } = state;
  const known = data instanceof Data ? view.places.filter((id) => data.place(id)) : view.places;
  state = {
    ...state, side, ...NOTHING_OPEN, ...(back && { ...SEARCH_SHUT, menu: "", sheet }), ...AT_PLACE,
    places: known, active: known.includes(view.active) ? view.active : (known[0] ?? ""), hotel: view.hotel,
    filters: { chains: new Set(view.chains), brands: new Set(view.brands) }, lost: known.length < view.places.length,
  };
  loadHotels();
  draw();
}

export function start(render: () => void): void {
  draw = render;
  narrow.addEventListener("change", () => set({ phone: narrow.matches }));
  night.addEventListener("change", () => { if (!savedTheme()) set({ theme: night.matches ? "dark" : "light" }); });
  window.addEventListener("storage", (event) => { if (event.key === THEME || event.key === null) set({ theme: savedTheme() ?? (night.matches ? "dark" : "light") }); });
  window.addEventListener("popstate", () => {
    ledAway = (history.state as { by?: Left } | null)?.by ?? "";
    // What it led to may not have been drawn yet, and then the focus is still waiting for that.
    if (ledAway) focusNext = "";
    readAddress(true, ledAway ? ledAway.sheet : "half");
    // The button that had it is gone with the screen it was on.
    if (HAS_EXPLORE && state.side === "hotels" && !focusNext && state.places.length) { focusNext = state.hotel ? "card" : "list"; draw(); }
  });
  readAddress(false);
  loadPlaces();
}

/** Goes to an address on any side, as a step that Back undoes. */
export function visit(url: string, from: Side | null = null): void {
  ledAway = null;
  left[state.side] = location.search || "/";
  const { by, ...here } = (history.state ?? {}) as { by?: Left };
  if (by || leftBy) history.replaceState({ ...here, ...(leftBy && { by: leftBy }) }, "");
  leftBy = null;
  history.pushState(from && { from }, "", url);
  readAddress(true);
}
/** How a card was left: by which button, and how far it was scrolled and its sheet pulled up. */
export interface Left { button: string; top: number; sheet: Sheet }
/** Says which button the next `visit` is from. It is kept with the step that is left, so that Back gives that one the focus again. Forward and Back once more do too. */
export const leaveBy = (button: string, top: number) => { leftBy = { button, top, sheet: state.sheet }; };
let leftBy: Left | null = null;
/** What Back or Forward has just returned to was left like this, or by none of those buttons. Null without such a step. */
let ledAway: Left | "" | null = null;
/** Read once. */
export function takesBack(): Left | "" | null {
  const by = ledAway;
  ledAway = null;
  return by;
}
/** The side that what is on show was opened from, which is then one step back. */
export const cameFrom = (): Side | undefined => (history.state as { from?: Side } | null)?.from;
export const fromSaved = (): boolean => cameFrom() === "saved";
let leaving = false;
export function goBack(): void {
  // The step takes a moment, and a second tap would be a second step.
  if (leaving) return;
  leaving = true;
  window.addEventListener("popstate", () => { leaving = false; }, { once: true });
  focusNext = "list";
  history.back();
}
/** Changes the address without a step for Back. It is still what was opened from Saved while it is about the `same` thing. Opened from an airport it always is, since the way back to that stays. */
export const rewrite = (url: string, same: boolean) => history.replaceState(same || (cameFrom() && !fromSaved()) ? history.state : null, "", url);
export const switchTo = (side: State["side"]) => { if (side !== state.side) visit(left[side]); };
/** The hotel side, at one place. */
export const visitHotels = (place: string, chain: ChainId | "", from: Side | null = null) => {
  focusNext = "list";
  visit(writeView({ places: [place], active: place, chains: chain ? [chain] : [], brands: [], hotel: "" }), from);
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
export const focusSoon = (what: "list" | "card") => { focusNext = what; };
export function takesFocus(what: "list" | "card"): boolean {
  if (focusNext !== what) return false;
  focusNext = "";
  return true;
}

/** Shows a place from the search: beside the others when one is being added, and otherwise in place of the one on show. */
export function addPlace(id: string): void {
  focusNext = "list";
  moves++;
  const { adding } = state;
  const { places, active } = own();
  const next = places.includes(id) ? places : adding ? [...places, id] : active ? places.map((p) => (p === active ? id : p)) : [id];
  const patch = { places: next, active: id, ...NOTHING_OPEN, ...SEARCH_SHUT, ...AT_PLACE, menu: "", sheet: "half", lost: false } as const;
  if (state.side === "hotels") set(patch);
  else {
    // From another side, as one step that Back undoes.
    const { chains, brands } = state.filters;
    state = { ...state, ...SEARCH_SHUT };
    return visit(writeView({ places: next, active: id, chains: [...chains], brands: [...brands], hotel: "" }));
  }
  loadHotels();
  draw();
}

/** The places as they were picked, with the one the map has left in place of the part of the world it is on now. */
const own = () => {
  const { places, active, was } = state;
  return was ? { places: [...new Set(places.map((p) => (p === active ? was : p)))], active: was } : { places, active };
};

/** The widest view that is listed, in degrees. A wider one would download most of the world. */
export const WIDEST = 60;
/** Counts up with each move of the map, so that a slow answer to an old one is dropped. */
let moves = 0;
/** Lists the part of the world on the map, in place of the place on show. */
export function followMap(box: Box): void {
  const { data, active } = state;
  const id = areaId(box);
  if (!active || !(data instanceof Data)) return;
  const move = ++moves;
  if (box[2] - box[0] > WIDEST) return set({ far: true, stuck: null });
  const area = data.place(id);
  if (!area) return;
  const was = state.was || (active.startsWith("@") ? "" : active);
  // The old list stays until the new one is here.
  data.hotelsIn(area).then((list) => {
    if (move !== moves || state.side !== "hotels" || state.active !== active) return;
    const places = state.places.map((p) => (p === active ? id : p));
    const kept = Object.fromEntries(Object.entries(state.hotels).filter(([p]) => !p.startsWith("@") || places.includes(p)));
    set({ places, active: id, hotels: { ...kept, [id]: list }, followed: true, was, far: false, stuck: null, lost: false }, true);
  }, (error: unknown) => { console.warn(error); if (move === moves && state.side === "hotels" && state.active === active) set({ far: false, stuck: box }); });
}
/** The map came close enough by itself, as when a hotel is opened, so the advice to zoom in goes. The list stays. */
export const cameNear = () => set({ far: false });
/** Goes back to the place the map left. */
export function backToPlace(): void {
  if (!state.was) return;
  moves++;
  set({ ...own(), ...NOTHING_OPEN, ...AT_PLACE }, true);
  loadHotels();
}

export function dropPlace(id: string): void {
  const places = state.places.filter((p) => p !== id);
  if (!places.length) return goHome();
  set({ places, lost: false, active: state.active === id ? places[0]! : state.active, ...(state.active === id ? { ...NOTHING_OPEN, ...AT_PLACE } : {}) });
}

export function goHome(): void {
  set({ places: [], active: "", ...NOTHING_OPEN, ...SEARCH_SHUT, filters: { chains: new Set(), brands: new Set() }, menu: "", sheet: "half", lost: false, ...AT_PLACE });
}

export function showPlace(id: string): void {
  moves++;
  set({ places: own().places, active: id, ...NOTHING_OPEN, ...AT_PLACE }, true);
  loadHotels();
}
export const setFilters = (filters: Filters) => set({ filters, ...NOTHING_OPEN });
export const clearFilters = () => setFilters({ chains: new Set(), brands: new Set() });
export const closeCard = () => set(NOTHING_OPEN);
export function openHotel(h: Hotel, from: Hotel[] | null = null): void {
  focusNext = "card";
  set({ hotel: h.id, group: null, back: from, sheet: "half" });
}
export function openGroup(group: Hotel[]): void {
  focusNext = "card";
  set({ hotel: "", group, back: null, sheet: "half" });
}
export const openSearch = (adding = false) => set({ finding: true, query: "", row: -1, menu: "", adding });
export const shutSearch = () => set(SEARCH_SHUT);

export function placeOf(id: string): Place | undefined {
  const place = state.data instanceof Data ? state.data.place(id) : undefined;
  if (!place?.box) return place;
  const nth = state.places.filter((p) => p.startsWith("@")).indexOf(id);
  return nth > 0 ? { ...place, name: `${place.name} ${nth + 1}` } : place;
}

export function setTheme(theme: Theme): void {
  try { localStorage.setItem(THEME, theme); } catch { /* Keeps it for this visit only. */ }
  set({ theme });
}

/** The places that match what's typed, or the featured ones not picked yet. */
export function suggestions(query: string): Place[] {
  if (query.trim()) return search(index, query);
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
/** The open hotel. It stays open when the map leaves it behind. */
export const selected = () => {
  const { hotel, data, active, filters } = state;
  if (!hotel || !Array.isArray(state.hotels[active])) return undefined;
  const away = () => { const h = active.startsWith("@") && data instanceof Data ? data.hotel(hotel) : undefined; return h && matches(h, filters) ? h : undefined; };
  return shownHotels().find((h) => h.id === hotel) ?? away();
};
