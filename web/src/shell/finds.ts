// What the one search offers. Hotels, Flights and Trains each answer for themselves, and the side on show comes first.
import { FEATURED, HAS_FLIGHTS, HAS_TRAINS, addPlace, getState, loadPlaces, placeOf, redraw, shutSearch, suggestions } from "../store.ts";
import { Data, type Place } from "../data.ts";
import { fold, searchKey } from "../../../shared/text.ts";
import { hotels, placeLine } from "../text.ts";
import type { Side } from "../url.ts";

export type Kind = "place" | "airport" | "airline" | "route" | "city" | "station" | "train" | "company" | "missing";
export interface Found {
  kind: Kind;
  title: string;
  sub: string;
  right: string;
  go(): void;
}
export interface Finds {
  status(): "ready" | "loading" | "failed";
  /** With nothing typed, a few to start with. */
  find(query: string): Found[];
  retry(): void;
}
export interface Group { side: Side; status: "ready" | "loading" | "failed"; found: Found[]; retry(): void }

/** The other name that matched, when nothing on show explains the match ("Santorini" finds Thira). */
function otherName(place: Place, query: string): string {
  const q = searchKey(query);
  const words = q.split(" ");
  if (!q || words.some((word) => ` ${searchKey(`${place.name} ${place.where}`)}`.includes(` ${word}`))) return "";
  return place.alias.find((alias) => ` ${searchKey(alias)}`.includes(` ${words[0]}`) && fold(alias) !== fold(place.name)) ?? "";
}

const places: Finds = {
  status: () => { const { data } = getState(); return data instanceof Data ? "ready" : data; },
  retry: loadPlaces,
  find(query) {
    // The few on the start screen are known before the list of places is.
    if (!query.trim() && !(getState().data instanceof Data)) return FEATURED.map((f) => ({ kind: "place", title: f.name, sub: "", right: hotels(f.count), go: () => addPlace(f.id) }));
    const found = suggestions(query);
    return found.map((place) => {
      const other = otherName(place, query);
      return { kind: "place", title: place.name, sub: `${other ? `Also called ${other}. ` : ""}${placeLine(place, found)}`, right: getState().places.includes(place.id) ? "Added" : hotels(place.count), go: () => addPlace(place.id) };
    });
  },
};
const answers: Partial<Record<Side, Finds>> = { hotels: places };
/** Each side says what it finds once its data is asked for. */
export const answer = (side: Side, finds: Finds) => { answers[side] = finds; };

const LOAD: Record<Side, () => Promise<unknown>> = { explore: async () => {}, hotels: async () => {}, flights: () => import("../flights/store.ts"), trains: () => import("../trains/store.ts"), saved: async () => {} };
const asked = new Set<Side>();
const broken = new Set<Side>();
/** Gets every side ready to be searched, the first time someone goes to the search box. */
export function wakeSearch(): void {
  for (const side of ["flights", "trains"] as const) {
    if (!(side === "flights" ? HAS_FLIGHTS : HAS_TRAINS) || asked.has(side)) continue;
    asked.add(side);
    LOAD[side]().then(() => broken.delete(side), (error: unknown) => { console.warn(error); asked.delete(side); broken.add(side); }).then(redraw);
  }
}

/** The most rows from each side: more from the one on show. */
const MOST = { own: 6, other: 3 };

/** The answers of every side, the one on show first. While a place is being added, places alone. Explore answers only on its own side. */
export function groups(): Group[] {
  const { side: on, query, adding } = getState();
  // Saved has nothing of its own to find, so there it is as on Hotels.
  const side = on === "saved" ? "hotels" : on;
  const typed = !!query.trim();
  const order: Side[] = adding ? [side === "explore" ? "explore" : "hotels"] : [side, ...(["hotels", "flights", "trains"] as const).filter((s) => s !== side && (s === "hotels" || (s === "flights" ? HAS_FLIGHTS : HAS_TRAINS)))];
  return order.flatMap((s): Group[] => {
    const own = s === order[0];
    // The other sides wait for a letter.
    if (!own && !typed) return [];
    const finds = answers[s];
    const status = finds?.status() ?? (broken.has(s) ? "failed" : "loading");
    const known = finds && (status === "ready" || (!typed && s === "hotels"));
    return [{ side: s, status: known ? "ready" : status, found: known ? finds.find(query).filter((f) => own || side !== "explore" || f.kind !== "airport").slice(0, own ? MOST.own : MOST.other).map((f) => ({ ...f, go: () => { f.go(); shutSearch(); } })) : [], retry: () => { wakeSearch(); finds?.retry(); } }];
  });
}
