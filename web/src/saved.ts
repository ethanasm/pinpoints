// What someone keeps to come back to. Each is the address its page has on the site, without the filters, so the site and
// the app can keep the same list. Pure functions: where the list is kept is up to whoever uses them.
import { CHAINS } from "../../shared/chains.ts";
import { chainOf } from "../../shared/data.ts";
import type { Hotel, Place } from "./data.ts";
import { readFlights, START as NO_FLIGHTS, writeFlights, type View as FlightView } from "./flights/view.ts";
import { brandAndChain } from "./text.ts";
import { readTrains, START as NO_TRAINS, writeTrains, type View as TrainView } from "./trains/view.ts";
import { ringOf, type Ring } from "../../shared/geo.ts";
import { readView, sideOf, writeView } from "./url.ts";

export interface Item {
  /** Its address, which is also what tells two apart: "?in=tuscany-it", "?fly=SFO~TYO". */
  at: string;
  name: string;
  /** Said under the name until the data is read. Nothing that a newer file could change. */
  note: string;
  /** Where a hotel is, since hotels are read by area. */
  spot?: [lat: number, lon: number];
  /**
   * The list of an airport's hotels that a hotel was saved from, with its filters: "?in=near:MDW,...&chain=hyatt". It opens there again.
   * For a flight, its address with the hotel programs it was about: "?fly=SFO~CHI&near=marriott~hyatt". */
  via?: string;
}
export interface Saved extends Item {
  /** When, in milliseconds. */
  when: number;
}

export type Kind = "places" | "hotels" | "flights" | "trains";
export function kindOf(at: string): Kind | undefined {
  const side = sideOf(at);
  if (side === "flights") { const { from, airline } = readFlights(at); return from || airline ? side : undefined; }
  if (side === "trains") { const { from, company } = readTrains(at); return from || company ? side : undefined; }
  const { hotel, places } = readView(at);
  return hotel ? "hotels" : places.length ? "places" : undefined;
}

const address = (view: Partial<ReturnType<typeof readView>>) => writeView({ places: [], active: "", chains: [], brands: [], hotel: "", ...view });

/** A part of the map that was only searched has no name to keep it by, and neither has what is around a station. */
export const placeItem = (p: Place): Item | undefined => (p.box && !p.ring?.code ? undefined : { at: address({ places: [p.id] }), name: p.name, note: p.where });
/** An address as the list of an airport's hotels, with nothing else in it, or nothing when it isn't one. */
export function viaOf(at: string): { via: string; airport: Ring } | undefined {
  const { active, chains, brands } = readView(at);
  const airport = ringOf(active);
  return airport?.code ? { via: address({ places: [active], active, chains, brands }), airport } : undefined;
}
export const hotelItem = (h: Hotel, via?: string): Item => ({ at: address({ hotel: h.id }), name: h.name, note: brandAndChain(h), spot: [h.lat, h.lon], ...(via && viaOf(via) && { via: viaOf(via)!.via }) });

/** A route's address with the hotel programs picked for it in Explore, or nothing without any. */
const programsAt = ({ from, to, airline, near }: FlightView): string | undefined => (to && near?.length ? writeFlights({ ...NO_FLIGHTS, from, to, airline, near }) : undefined);

/** `name` is what the page is called, and `where` a train town's state or country, since many share a name. With an airline picked it is about that airline there. */
export function flightItem(view: FlightView, name: string, flown = ""): Item {
  const { from, to, airline } = view;
  const via = programsAt(view);
  return { at: writeFlights({ ...NO_FLIGHTS, from, to, airline }), name: from && flown ? `${name}, ${flown}` : name, note: to ? "Nonstop route" : from || "Airline", ...(via && { via }) };
}
/** Of a train with a name, each way is a thing of its own. */
export function trainItem({ from, to, company, line, back }: TrainView, name: string, run = "", where = ""): Item {
  return { at: writeTrains({ ...NO_TRAINS, from, to, company, line, back }), name: from && run ? `${name}, ${run}` : name, note: to ? "Train route" : from ? where || "Trains from here" : line ? run || "Train" : "Train company" };
}

export const placeOf = (at: string) => readView(at).places[0] ?? "";
export const hotelOf = (at: string) => readView(at).hotel;

export const newest = (list: Saved[]) => [...list].sort((a, b) => b.when - a.when);
export const has = (list: Saved[], at: string) => list.some((s) => s.at === at);
export const without = (list: Saved[], at: string) => list.filter((s) => s.at !== at);
/** Newest first. Saving again what is there changes nothing. */
export const withItem = (list: Saved[], item: Saved) => (has(list, item.at) ? list : newest([item, ...list]));
/** Everything in either list, once. */
export const both = (a: Saved[], b: Saved[]) => newest([...a, ...b.filter((s) => !has(a, s.at))]);

export const writeSaved = (list: Saved[]) => JSON.stringify(list);

/** Only for the route it was kept with. */
function flightVia(at: string, via: string): string | undefined {
  const [own, { near = [] }] = [readFlights(at), readFlights(via)];
  return sideOf(via) === "flights" ? programsAt({ ...own, near }) : undefined;
}

/** What was kept, or null when it can't be read. An entry that makes no sense is left out, and the rest stay. */
export function readSaved(text: string): Saved[] | null {
  let kept: unknown;
  try { kept = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(kept)) return null;
  const list: Saved[] = [];
  for (const one of kept as (Partial<Saved> | null)[]) {
    if (!one || typeof one.at !== "string" || typeof one.name !== "string" || typeof one.when !== "number") continue;
    const kind = kindOf(one.at);
    const spot = Array.isArray(one.spot) && one.spot.length === 2 && one.spot.every(Number.isFinite) && Math.abs(one.spot[0]) <= 90 && Math.abs(one.spot[1]) <= 180 ? one.spot : undefined;
    const known = kind !== "hotels" || (!!spot && CHAINS.some((c) => c.id === chainOf(hotelOf(one.at!))));
    const via = typeof one.via !== "string" ? undefined : kind === "hotels" ? viaOf(one.via)?.via : kind === "flights" ? flightVia(one.at, one.via) : undefined;
    if (!kind || !known || has(list, one.at)) continue;
    list.push({ at: one.at, name: one.name, note: typeof one.note === "string" ? one.note : "", when: one.when, ...(spot && { spot }), ...(via && { via }) });
  }
  return newest(list);
}
