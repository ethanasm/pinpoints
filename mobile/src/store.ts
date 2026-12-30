// What the screens share: the hotels, and the programs and brands ticked. Which place and hotel
// are open is in the screen's own address, so that going back works as it does everywhere on iOS.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Pack } from "../../shared/pack.ts";
import { Data, type Hotel, type Place } from "../../web/src/data.ts";
import type { Filters } from "../../web/src/filter.ts";
import { buildIndex, type Index } from "../../web/src/search.ts";
import { fetchNewer, forget, newest } from "./files.ts";

export interface State {
  data: Data | "loading" | "failed";
  index: Index;
  filters: Filters;
}

export const NO_FILTERS: Filters = { chains: new Set(), brands: new Set() };

let state: State = { data: "loading", index: [], filters: NO_FILTERS };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useStore = () => useSyncExternalStore(subscribe, () => state);
export const setFilters = (filters: Filters) => set({ filters });

let pack: Pack | undefined;
/** When to look for newer hotels again. */
let next = 0;
let checking = false;
/** Newer hotels, waiting for a moment when no place is open. */
let waiting: Pack | null = null;
const MINUTE = 60_000;

async function use(from: Pack): Promise<void> {
  // Reading is quick, but not so quick that every row should wait for it in one go.
  const data = await Data.load(async (name) => {
    const text = from.read(name);
    if (text === null) throw new Error(`No ${name}`);
    return JSON.parse(text) as unknown;
  });
  pack = from;
  set({ data, index: buildIndex(data.places) });
}

export async function load(): Promise<void> {
  set({ data: "loading" });
  try {
    try {
      await use(await newest());
    } catch (error) {
      // A damaged download must not stand in the way of the copy inside the app.
      console.warn(error);
      forget();
      await use(await newest());
    }
  } catch (error) {
    console.warn(error);
    set({ data: "failed" });
  }
}

/** Looks for newer hotels, at most every few hours, or sooner when the last try failed. */
export async function refresh(): Promise<void> {
  if (!pack || checking || Date.now() < next) return;
  checking = true;
  const newer = await fetchNewer(pack);
  checking = false;
  next = Date.now() + (newer === "failed" ? 10 : 360) * MINUTE;
  if (typeof newer === "object") waiting = newer;
}

/** Called on the start screen, where swapping the hotels changes nothing that someone is looking at. */
export function takeNewer(): void {
  if (!waiting) return;
  const newer = waiting;
  waiting = null;
  use(newer).catch(console.warn);
}

export type Loaded = Hotel[] | "loading" | "failed";

/** The hotels of a place, once they are read. */
export function useHotels(data: State["data"], place: Place | undefined): Loaded {
  const [hotels, setHotels] = useState<Loaded>("loading");
  useEffect(() => {
    if (!(data instanceof Data) || !place) return;
    let gone = false;
    setHotels("loading");
    data.hotelsIn(place).then((list) => { if (!gone) setHotels(list); }, () => { if (!gone) setHotels("failed"); });
    return () => { gone = true; };
  }, [data, place]);
  return hotels;
}
