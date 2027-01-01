// What someone keeps to come back to. Each is the address its page has on the site, without the filters, so the site and
// the app can keep the same list. Pure functions: where the list is kept is up to whoever uses them.
import type { Hotel, Place } from "./data.ts";
import { airlinePage, airportPage, routePage as flightRoute } from "./flights/page.ts";
import type { Net as Flights } from "./flights/net.ts";
import { readFlights, START as NO_FLIGHTS, writeFlights, type View as FlightView } from "./flights/view.ts";
import { age } from "./flights/words.ts";
import { brandAndChain } from "./text.ts";
import type { Net as Trains } from "./trains/net.ts";
import { companyPage, placePage, routePage as trainRoute } from "./trains/page.ts";
import { servicesOf } from "./trains/service.ts";
import { readTrains, START as NO_TRAINS, writeTrains, type View as TrainView } from "./trains/view.ts";
import { weekday } from "./trains/words.ts";
import { readView, sideOf, writeView } from "./url.ts";

export interface Item {
  /** Its address, which is also what tells two apart: "?in=tuscany-it", "?fly=SFO~TYO". */
  at: string;
  name: string;
  /** Said under the name until the data is read. Nothing that a newer file could change. */
  note: string;
  /** Where a hotel is, since hotels are read by area. */
  spot?: [lat: number, lon: number];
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
export const hotelItem = (h: Hotel): Item => ({ at: address({ hotel: h.id }), name: h.name, note: brandAndChain(h), spot: [h.lat, h.lon] });

/** `name` is what the page is called, and `where` a train town's state or country, since many share a name. With an airline picked it is about that airline there. */
export function flightItem({ from, to, airline }: FlightView, name: string, flown = ""): Item {
  return { at: writeFlights({ ...NO_FLIGHTS, from, to, airline }), name: from && flown ? `${name}, ${flown}` : name, note: to ? "Nonstop route" : from || "Airline" };
}
export function trainItem({ from, to, company, line }: TrainView, name: string, run = "", where = ""): Item {
  return { at: writeTrains({ ...NO_TRAINS, from, to, company, line }), name: from && run ? `${name}, ${run}` : name, note: to ? "Train route" : from ? where || "Trains from here" : line ? run || "Train" : "Train company" };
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

/** What was kept, or null when it can't be read. An entry that makes no sense is left out, and the rest stay. */
export function readSaved(text: string): Saved[] | null {
  let kept: unknown;
  try { kept = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(kept)) return null;
  const list: Saved[] = [];
  for (const one of kept as (Partial<Saved> | null)[]) {
    if (!one || typeof one.at !== "string" || typeof one.name !== "string" || typeof one.when !== "number") continue;
    const kind = kindOf(one.at);
    const spot = Array.isArray(one.spot) && one.spot.length === 2 && one.spot.every(Number.isFinite) ? one.spot : undefined;
    if (!kind || (kind === "hotels" && !spot) || has(list, one.at)) continue;
    list.push({ at: one.at, name: one.name, note: typeof one.note === "string" ? one.note : "", when: one.when, ...(spot && { spot }) });
  }
  return newest(list);
}

/** What the data says about it now, "" for nothing worth saying, or null when it isn't in there any more. */
export function flightLine(net: Flights, at: string, now = Date.now()): string | null {
  const view = readFlights(at);
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  if (age(net.to, now) === "gone") return "";
  if ((view.from && !from) || (view.to && !to) || (view.airline && !net.airlines.get(view.airline))) return null;
  return (from && to ? flightRoute(net, from, to, view) : from ? airportPage(net, from, view) : airlinePage(net, view.airline, view)).brief;
}

export function trainLine(net: Trains, at: string): string | null {
  const view = readTrains(at);
  const [from, to, company] = [net.spot(view.from), net.spot(view.to), net.companies.get(view.company)];
  if ((view.from && !from) || (view.to && !to) || (view.company && !company)) return null;
  if (view.line) return servicesOf(net, view.company).some((s) => s.id === view.line) ? company!.name : null;
  const { brief } = from && to ? trainRoute(net, from, to, view, weekday(), "") : from ? placePage(net, from, view) : companyPage(net, view.company, view);
  // "Some of its routes" is for under a heading that says whose.
  return brief.startsWith("Some of") ? "" : brief;
}
