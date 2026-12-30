// What the hotel screens share: the hotels, and the programs and brands ticked. Which place and hotel
// are open is in the screen's own address, so that going back works as it does everywhere on iOS.
import type { useRouter } from "expo-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ChainId } from "../../shared/chains.ts";
import { Data, type Hotel, type Place } from "../../web/src/data.ts";
import type { Filters } from "../../web/src/filter.ts";
import { buildIndex, type Index } from "../../web/src/search.ts";
import { source, type Ready } from "./source.ts";

export interface State {
  data: Ready<Data>;
  index: Index;
  filters: Filters;
}

export const hotelSource = source("hotels", async (pack) => {
  // Reading is quick, but not so quick that every row should wait for it in one go.
  const data = await Data.load(async (name) => {
    const text = pack.read(name);
    if (text === null) throw new Error(`No ${name}`);
    return JSON.parse(text) as unknown;
  });
  return { data, index: buildIndex(data.places) };
});

export const NO_FILTERS: Filters = { chains: new Set(), brands: new Set() };
let filters = NO_FILTERS;
const listeners = new Set<() => void>();
export const setFilters = (to: Filters) => {
  filters = to;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const NONE: Index = [];
export function useStore(): State {
  const now = hotelSource.use();
  const ticked = useSyncExternalStore(subscribe, () => filters);
  return typeof now === "string" ? { data: now, index: NONE, filters: ticked } : { ...now, filters: ticked };
}

/** From the other tabs: a place on the hotel tab with one program ticked, or all of them. The start screen is put under it, to go back to. */
export function openHotels(router: ReturnType<typeof useRouter>, place: string, chain: ChainId | ""): void {
  setFilters({ chains: new Set(chain ? [chain] : []), brands: new Set() });
  router.navigate({ pathname: "/place/[id]", params: { id: place } }, { withAnchor: true });
}

/** The hotels of a place, once they are read. */
export function useHotels(data: State["data"], place: Place | undefined): Ready<Hotel[]> {
  const [hotels, setHotels] = useState<Ready<Hotel[]>>("loading");
  useEffect(() => {
    if (!(data instanceof Data) || !place) return;
    let gone = false;
    setHotels("loading");
    data.hotelsIn(place).then((list) => { if (!gone) setHotels(list); }, () => { if (!gone) setHotels("failed"); });
    return () => { gone = true; };
  }, [data, place]);
  return hotels;
}
