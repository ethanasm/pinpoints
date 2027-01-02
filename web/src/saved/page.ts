// What the Saved list shows, worked out from what was kept and the data of each side. Pure.
import { within } from "../../../shared/geo.ts";
import { chainColor } from "../../../shared/chains.ts";
import { chainOf } from "../../../shared/data.ts";
import type { Hotel, Place } from "../data.ts";
import type { Airline, Net as Flights } from "../flights/net.ts";
import { routePage as flightRoute } from "../flights/page.ts";
import { readFlights } from "../flights/view.ts";
import { age } from "../flights/words.ts";
import { matches } from "../filter.ts";
import { areaAround } from "../found.ts";
import { flightLine, trainLine } from "../said.ts";
import { hotelOf, kindOf, viaOf, type Kind, type Saved } from "../saved.ts";
import { arc, drawable } from "../side/arcs.ts";
import type { Dot, Scene } from "../side/scene.ts";
import { drawn, type Tracks } from "../side/tracks.ts";
import { brandAndChain, hotels as count } from "../text.ts";
import type { Net as Trains } from "../trains/net.ts";
import { routePage as trainRoute, servicePage, wayOf } from "../trains/page.ts";
import { servicesOf } from "../trains/service.ts";
import { readTrains } from "../trains/view.ts";
import { weekday } from "../trains/words.ts";
import { readView, writeView } from "../url.ts";

export type Group = "places" | "hotels" | "routes";
export const GROUPS: [Group, string][] = [["places", "Places"], ["hotels", "Hotels"], ["routes", "Routes"]];

/** An airport or a town with trains is a place too. What an airline or a train company flies or runs is routes. */
export function groupOf(at: string): Group {
  const kind = kindOf(at);
  if (kind === "flights") { const { from, to } = readFlights(at); return from && !to ? "places" : "routes"; }
  if (kind === "trains") { const { from, to } = readTrains(at); return from && !to ? "places" : "routes"; }
  return kind === "hotels" ? "hotels" : "places";
}

/** Everything saved now and what was taken off since the list was opened, which stays so that it can be put back. Newest first. */
export const listed = (now: Saved[], before: Saved[]): Saved[] => [...now, ...before.filter((b) => !now.some((s) => s.at === b.at))].sort((a, b) => b.when - a.when);

export interface Row { name: string; sub: string; /** Left out when there is nothing left to open. */ open?: string }
/** What the data says about something, and what of it the map shows. Undefined until it is known. */
export interface Said {
  line: string | null;
  scene?: Pick<Scene, "routes" | "fast" | "dots">;
  /** The actual nonstop legs by airport pair, with the saved airline filter applied. */
  nonstop?: { pairs: ReturnType<typeof flightRoute>["pairs"]; airline: Airline | undefined };
}

export function sayFlight(net: Flights, at: string, now = Date.now()): Said {
  const line = flightLine(net, at, now);
  if (line === null || age(net.to, now) === "gone") return { line };
  const view = readFlights(at);
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  if (from && to) {
    const { pairs, scene } = flightRoute(net, from, to, view);
    // Without a nonstop flight that would be the ways with one stop, which aren't what was saved.
    if (!pairs.length) return { line, scene: { routes: [], dots: scene.dots.filter((d) => d.main) } };
    return { line, scene: { routes: scene.routes, dots: scene.dots }, nonstop: { pairs, airline: net.airlines.get(view.airline) } };
  }
  const airport = from?.airports[0];
  return { line, ...(airport && { scene: { routes: [], dots: [{ place: { id: at, label: from!.label, city: from!.label, lat: airport.lat, lon: airport.lon }, weight: 0.6 }] } }) };
}

export function sayTrain(net: Trains, at: string): Said {
  const line = trainLine(net, at);
  if (line === null) return { line };
  const view = readTrains(at);
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  const service = view.line ? servicesOf(net, view.company).find((s) => s.id === view.line) : undefined;
  const page = service && servicePage(net, service, view, weekday(), "");
  const scene = from && to ? trainRoute(net, from, to, view, weekday(), "").scene : page?.scene;
  // Only where it starts and ends, or the stops of one train would hide the rest of the list.
  if (scene) return { line: page ? wayOf(line, page) : line, scene: { routes: scene.routes, ...(scene.fast && { fast: scene.fast }), dots: scene.dots.filter((d) => d.main) } };
  const station = from?.stations[0];
  return { line, ...(station && { scene: { routes: [], dots: [{ place: { id: at, label: from!.label, city: from!.label, lat: station.lat, lon: station.lon }, weight: 0.6 }] } }) };
}

/** A hotel's own address says nothing of where it is, so it opens with the part of the map around it. */
const AROUND = 3;
/** The airport whose hotels it was saved from, unless its spot was corrected to somewhere else since. */
const savedFrom = (via: string | undefined, [lat, lon]: readonly [number, number]) => { const from = via ? viaOf(via) : undefined; return from && within(from.airport, { lat, lon }) ? from : undefined; };
export const openHotelAt = (at: string, spot: readonly [number, number], via?: string, hotel?: Hotel): string => {
  const from = savedFrom(via, spot);
  if (from) {
    const view = readView(from.via);
    // Its brand may have another name by now, and a filter that hides it would open without it.
    const fits = !hotel || matches(hotel, { chains: new Set(view.chains), brands: new Set(view.brands) });
    return writeView({ ...view, ...(!fits && { chains: [], brands: [] }), hotel: hotelOf(at) });
  }
  const area = areaAround({ lat: spot[0], lon: spot[1] }, AROUND);
  return writeView({ places: [area], active: area, chains: [], brands: [], hotel: hotelOf(at) });
};

/** The list and what of it is shown, in its address so that Back comes to the same. */
export const readGroup = (query: string): Group | "" => GROUPS.find(([key]) => key === new URLSearchParams(query).get("saved"))?.[0] ?? "";
export const writeGroup = (group: Group | "") => (group ? `?saved=${group}` : "?saved");

/** `hotel` is null once it isn't on our list any more, and undefined until that is known. So is `place`. */
export function rowOf({ at, name, note, spot, via }: Saved, known: { hotel?: Hotel | null | undefined; place?: Place | null | undefined; said?: Said | undefined }): Row {
  const kind = kindOf(at);
  const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" · ");
  if (kind === "hotels") {
    const { hotel } = known;
    if (hotel === null) return { name, sub: "No longer on our list, so it may have closed" };
    const where = hotel ? [hotel.lat, hotel.lon] as const : spot!;
    const from = savedFrom(via, where);
    return { name: hotel?.name ?? name, sub: join("Hotel", hotel ? brandAndChain(hotel) : note, from && `near ${from.airport.code}`), open: openHotelAt(at, where, via, hotel) };
  }
  if (kind === "places") {
    const { place } = known;
    if (place === null) return { name, sub: "We have no hotels here any more" };
    return { name, sub: join("Place", note, place && !place.box && count(place.count)), open: at };
  }
  const line = known.said?.line;
  const flight = kind === "flights";
  if (line === null) return { name, sub: flight ? "Not in the latest flights" : "Not in the latest timetables", open: (flight && via) || at };
  // For one place the note says which of that name it is, so it stays.
  return { name, sub: groupOf(at) === "places" ? join(note, line) : line ? join(flight ? "Flight" : "Train", line) : note, open: (flight && via) || at };
}

/** The middle of a place's hotels: half are on either side, so that a stray one doesn't pull it out to sea. */
export function middle(hotels: Hotel[]): [lat: number, lon: number] | undefined {
  if (!hotels.length) return undefined;
  const half = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;
  const from = hotels[0]!.lon;
  // Counted from the first of them, because Fiji is on both sides of 180.
  const lon = from + half(hotels.map((h) => ((h.lon - from + 540) % 360) - 180));
  return [half(hotels.map((h) => h.lat)), ((lon + 540) % 360) - 180];
}

/** Whether all the map can show is known. `lost` is what there is no more to come of, such as flights that didn't arrive. A hotel's spot was kept with it. */
export const allKnown = (items: Saved[], known: (at: string) => boolean, lost: Record<Kind, boolean>): boolean => items.every(({ at }) => known(at) || lost[kindOf(at)!]);

/** What a dot or a line on the map opens. The ends of a route say which end after its address. */
export const opens = (id: string): string => id.split(" ")[0]!;

/** Everything on one map: hotels in their program's color, flights curved over the globe, and trains along their railways. */
export function sceneOf(key: string, items: Saved[], about: { said(at: string): Said | undefined; spot(item: Saved): readonly [number, number] | undefined; tracks: Tracks | "loading" | undefined }): Scene {
  /** Everything saved has its own dot. An end of a route has one only where nothing saved is, and routes that end there share it. */
  const own: Dot[] = [];
  const ends = new Map<string, Dot>();
  const spotOf = ({ place }: Dot) => `${place.lat.toFixed(3)},${place.lon.toFixed(3)}`;
  const ready: (Omit<NonNullable<Scene["ready"]>[number], "on"> & { at: string; ends: string[] })[] = [];
  const routes: Scene["routes"] = [];
  for (const item of items) {
    const { at, name } = item;
    const kind = kindOf(at);
    if (kind === "hotels" || kind === "places") {
      const spot = about.spot(item);
      if (spot) own.push({ place: { id: at, label: name, city: at, lat: spot[0], lon: spot[1] }, weight: kind === "hotels" ? 0.8 : 1, ...(kind === "hotels" ? { color: chainColor(chainOf(hotelOf(at))) } : { ring: true }) });
      continue;
    }
    const scene = about.said(at)?.scene;
    if (!scene) continue;
    if (groupOf(at) === "places") own.push(...scene.dots.map((d) => ({ ...d, ring: true })));
    else scene.dots.forEach(({ place, weight }, i) => { const dot = { place: { ...place, id: `${at} ${i}` }, weight }; if (!ends.has(spotOf(dot))) ends.set(spotOf(dot), dot); });
    const way = { at, ends: scene.dots.map(spotOf) };
    for (const [a, b] of scene.routes) routes.push([a, b, [{ id: at, name }]]);
    if (kind === "flights") for (const [a, b] of scene.routes) for (const points of drawable(arc(a, b))) ready.push({ points, ...way });
    else for (const { points } of drawn({ routes: scene.routes, ...(scene.fast && { fast: scene.fast }) }, false, about.tracks)) ready.push({ points, ...way });
  }
  for (const dot of own) ends.delete(spotOf(dot));
  const ids = new Map([...ends.values(), ...own].map((d) => [spotOf(d), d.place.id]));
  return { key, routes, ready: ready.map(({ points, at, ends }) => ({ points, on: [at, ...ends.flatMap((spot) => ids.get(spot) ?? [])] })), dots: [...own, ...ends.values()] };
}
