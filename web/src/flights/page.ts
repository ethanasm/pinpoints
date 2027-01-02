// What each search on the Flights side shows, but not how: the site and the iPhone app draw it their own way. Pure.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { FLIGHT_STILLS, pixelOn, STILL } from "../../../shared/featured.ts";
import { NEAR_AIRPORT, ringId } from "../../../shared/geo.ts";
import { aChain, chainName, ofChain } from "../filter.ts";
import { arc } from "../side/arcs.ts";
import { colored, type Dot, type Place, type Scene } from "../side/scene.ts";
import { bestNear, nearOf, sharedCity, type Airline, type Airport, type Destination, type Leg, type Net, type OneStop, type Spot } from "./net.ts";
import type { View } from "./view.ts";
import { aWeek, count, daysBefore, names, UNCOUNTED } from "./words.ts";

/** How near its airport a hotel has to be to count, in miles. tools/site/flights.ts counts them. */
export const HOTEL = 40;

export interface Page {
  title: string;
  /** For a phone, where the search is already on screen above. */
  brief: string;
  /** What the page is called in the browser's tab, and the map aloud. */
  tab: string;
  scene: Scene;
  /** Some places are hidden by the hotel chain picked. */
  clear?: boolean;
  foot?: string;
}

const spotOn = ({ code, label, city, lat, lon }: Airport): Place => ({ id: code, label, city, lat, lon });
const way = (from: Airport, to: Airport): [Place, Place] => [spotOn(from), spotOn(to)];

const dotsFor = (list: { airport: Airport; size: number }[], mains: Airport[], chain: ChainId | ""): Dot[] => {
  const top = Math.max(1, ...list.map((l) => l.size));
  return [
    ...list.filter((l) => !mains.includes(l.airport)).map(({ airport, size }) => ({ place: spotOn(airport), weight: Math.sqrt(size / top), ...(chain && { note: String(nearOf(airport, chain)) }) })),
    ...mains.map((airport) => ({ place: spotOn(airport), weight: 1, main: true })),
  ];
};

export interface AirportPage extends Page {
  all: Destination[];
  /** Those with the chain picked. */
  list: Destination[];
  /** The same by country, its own first. */
  groups: [country: string, list: Destination[]][];
  /** Whether its airlines are listed instead. */
  airlines: boolean;
  who: ReturnType<Net["airlinesFrom"]>;
  /** The airline picked. */
  airline: Airline | undefined;
}

/** The airlines with the most destinations, the one picked among them, and how many more there are. */
export function chipsOf(who: AirportPage["who"], picked: string, most = 7): { few: AirportPage["who"]; more: number } {
  const sorted = [...who].sort((a, b) => b.places - a.places);
  const few = sorted.slice(0, most);
  const own = sorted.find((w) => w.airline.code === picked);
  if (own && !few.includes(own)) few[most - 1] = own;
  return { few, more: who.length - few.length };
}

export function airportPage(net: Net, from: Spot, { airline: code, chain, by }: View, all = net.destinations(from, code)): AirportPage {
  const airline = net.airlines.get(code);
  const list = chain ? all.filter((d) => nearOf(d.to, chain)) : all;
  const airlines = by === "airline" && !airline;
  const who = net.airlinesFrom(from);
  const groups = new Map<string, Destination[]>();
  for (const d of list) groups.set(d.to.country, [...(groups.get(d.to.country) ?? []), d]);
  const own = from.airports[0]!.country;
  const byHotels = (a: Destination, b: Destination) => (chain ? nearOf(b.to, chain) - nearOf(a.to, chain) : 0);
  const nothing = !all.length;
  const title = nothing ? `No regular nonstop flights tracked from ${from.label}`
    : chain && !airlines ? `${list.length} of ${count(all.length, "nonstop destination")} have ${aChain(chain)}`
      : airline ? `${airline.name} flies nonstop to ${count(all.length, "place")} from ${from.label}`
        : airlines ? `${count(who.length, "airline")} ${who.length === 1 ? "flies" : "fly"} nonstop from ${from.label}` : `${count(all.length, "nonstop destination")} from ${from.label}`;
  return {
    title,
    brief: nothing ? "No regular nonstop flights" : chain && !airlines ? title : airlines ? count(who.length, "airline") : count(all.length, "nonstop destination"),
    tab: airline ? `${airline.name} from ${from.label}` : `Flights from ${from.label}`,
    clear: !!chain && !airlines,
    scene: {
      key: `${from.code} ${code}`, routes: list.flatMap((d) => [...new Set(d.legs.map((l) => l.from))].map((a) => way(a, d.to))),
      dots: dotsFor(list.map((d) => ({ airport: d.to, size: chain ? nearOf(d.to, chain) : d.n || 1 })), from.airports, chain), ...colored(chain),
    },
    all, list, airlines, who, airline,
    groups: [...groups].sort((a, b) => Number(b[0] === own) - Number(a[0] === own) || b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).map(([country, ds]) => [country, [...ds].sort(byHotels)]),
  };
}

/** The row of one destination. */
export const placeWords = (d: Destination, chain: ChainId | "", airline: string) => ({
  name: d.to.label, tag: d.to.code, sub: airline ? (d.n ? "" : UNCOUNTED) : d.n ? names(d.legs) : `${names(d.legs)}. ${UNCOUNTED.toLowerCase()}`,
  ...(chain ? { right: ofChain(nearOf(d.to, chain), chain), under: aWeek(d.n), strong: true } : { right: aWeek(d.n) }),
});

export interface RoutePage extends Page {
  /** Nonstop flights by pair of airports, each under a heading of its own. */
  pairs: { key: string; heading: string; right: string; legs: Leg[] }[];
  /** The airports at its ends that have flights. */
  mains: Airport[];
  /** Ways there with one stop, when there is no nonstop flight. */
  stops: OneStop[];
  /** The city both ends are in, and what to say when nobody flies there nonstop. */
  city: string | undefined;
  why: string;
  /** Whether other airlines than the one picked fly there nonstop. */
  others: boolean;
}

export function routePage(net: Net, from: Spot, to: Spot, view: View): RoutePage {
  const airline = net.airlines.get(view.airline);
  const pairs = net.between(from, to, view.airline);
  const legs = pairs.flatMap((p) => p.legs);
  const airlines = new Set(legs.map((l) => l.airline)).size;
  const total = pairs.reduce((n, p) => n + p.n, 0);
  const stops = legs.length ? [] : net.oneStop(from, to, view.airline);
  const city = sharedCity(from, to);
  const many = from.airports.length > 1 || to.airports.length > 1;
  const mains = legs.length ? [...new Set(pairs.flatMap((p) => [p.from, p.to]))] : [from.airports[0]!, to.airports[0]!];
  const hubs = [...new Set(stops.map((s) => s.hub))];
  const fliers = new Set(stops.map((s) => s.airline)).size;
  const none = `No regular nonstop ${airline ? `${airline.name} ` : ""}flights`;
  return {
    title: !legs.length ? `${none} ${city ? "" : "tracked "}from ${from.label} to ${to.label}`
      : airline ? `${airline.name} flies nonstop from ${from.label} to ${to.label}` : `${count(airlines, "airline")} ${airlines === 1 ? "flies" : "fly"} nonstop from ${from.label} to ${to.label}`,
    brief: legs.length ? `${count(airlines, "airline")} nonstop${total ? `, ${aWeek(total)}` : ""}` : none,
    tab: `${from.label} to ${to.label}`,
    ...(stops.length && { foot: "We don't check connection times, so look these up with the airline." }),
    scene: {
      key: `${from.code}-${to.code} ${view.airline}`, bold: !!legs.length,
      routes: legs.length ? pairs.map((p) => way(p.from, p.to)) : hubs.flatMap((h) => [way(from.airports[0]!, h), way(h, to.airports[0]!)]),
      dots: dotsFor(stops.map((s) => ({ airport: s.hub, size: Math.min(s.first, s.then) })), mains, ""),
    },
    pairs: pairs.map((p) => ({ key: p.from.code + p.to.code, heading: !many ? "Nonstop" : from.airports.length > 1 ? `${p.from.label} to ${p.to.label}` : `To ${p.to.label}`, right: p.legs.length > 1 ? aWeek(p.n) : "", legs: p.legs })),
    mains: legs.length ? mains : [...from.airports, ...to.airports],
    stops, city, others: !legs.length && !!airline && net.between(from, to).length > 0,
    why: city ? `Both airports serve ${city}. Flights between them are nearly always planes being moved, so we leave them out.`
      : `${airline ? `${airline.name} wasn't` : "No airline was"} tracked flying this regularly in the four weeks to ${daysBefore(net.to, 0)}.${stops.length ? ` ${count(fliers, "airline")} ${fliers === 1 ? "flies" : "fly"} both legs with one stop.` : " We didn't find one airline that gets there with one stop either."}`,
  };
}

/** The map with a route open: everything from where it starts with this one marked, or the ways there with a stop. `every` is the page without the hotel chain, for a place that has none of it. */
export function opened(airport: AirportPage, route: RoutePage, every: () => AirportPage): { scene: Scene; picked: string[] } {
  if (!route.pairs.length) return { scene: route.scene, picked: [] };
  const picked = [...new Set(route.pairs.flatMap((p) => p.legs.map((l) => l.to.code)))];
  const drawn = new Set(airport.scene.dots.map((d) => d.place.id));
  return { scene: (picked.every((code) => drawn.has(code)) ? airport : every()).scene, picked };
}

export const legWords = (net: Net, l: Leg) => ({ name: l.airline.name, sub: l.n ? `Last seen ${daysBefore(net.to, l.quiet)}` : UNCOUNTED, right: aWeek(l.n) });
export const stopWords = (s: OneStop) => ({ name: s.airline.name, sub: `Change in ${s.hub.label}`, right: `${aWeek(s.first).replace(" a week", "")}, then`, under: aWeek(s.then) });

export interface AirlinePage extends Page {
  airline: Airline;
  /** How many airports it flies to, and those with the chain picked, the first ones first. */
  total: number;
  list: { airport: Airport; places: number }[];
}

export function airlinePage(net: Net, code: string, { chain }: View): AirlinePage {
  const airline = net.airlines.get(code)!;
  const { airports, routes } = net.whole(code);
  const list = chain ? airports.filter((a) => nearOf(a.airport, chain)).sort((a, b) => nearOf(b.airport, chain) - nearOf(a.airport, chain)) : airports;
  const open = new Set(list.map((l) => l.airport));
  return {
    title: chain ? `${list.length} of ${airline.name}'s ${count(airports.length, "airport")} have ${aChain(chain)} nearby` : `${airline.name} flies to ${count(airports.length, "airport")} on ${count(routes.length, "nonstop route")}`,
    brief: chain ? `${list.length} of ${count(airports.length, "airport")} have ${aChain(chain)}` : `${count(airports.length, "airport")}, ${count(routes.length, "route")}`,
    tab: `${airline.name} routes`,
    clear: !!chain,
    ...(airline.also.length && { foot: `Includes ${new Intl.ListFormat("en-US").format(airline.also)}.` }),
    scene: { key: code, routes: routes.filter((r) => open.has(r.from) && open.has(r.to)).map((r) => way(r.from, r.to)), dots: dotsFor(list.map((l) => ({ airport: l.airport, size: chain ? nearOf(l.airport, chain) : l.places })), [], chain), ...colored(chain) },
    airline, list, total: airports.length,
  };
}

const leaving = (places: number) => (places ? count(places, "destination") : "Arrivals only");
export const airportWords = ({ airport, places }: AirlinePage["list"][number], chain: ChainId | "") => ({
  name: airport.label, tag: airport.code, ...(chain ? { right: ofChain(nearOf(airport, chain), chain), under: leaving(places), strong: true } : { right: leaving(places) }),
});

/** The hotels where a route ends: near which airport, and the place on the hotel side that has them. */
export function hotelsAt(to: Spot): { airport: Airport; area: string; where: string } | null {
  const airport = bestNear(to);
  if (!nearOf(airport, "")) return null;
  return { airport, area: ringId({ ...airport, reach: NEAR_AIRPORT }), where: `near ${airport.city.split(" (")[0]}` };
}

/** One airport where a route ends, and the hotels near it. */
export interface AirportHotels { code: string; name: string; area: string; all: number; /** Of the programs picked, when that isn't all there are. */ match: number; chains: { id: ChainId; n: number }[] }
/** The hotels where a route ends, airport by airport, those with flights there first. A hotel can be near two of them, so they are never added up. */
export function hotelsByAirport(to: Spot, { pairs }: Pick<RoutePage, "pairs">, picked: readonly ChainId[]): AirportHotels[] {
  const flown = [...new Set(pairs.flatMap((p) => p.legs.map((l) => l.to)))];
  return (flown.length ? flown : to.airports).map((airport) => {
    const chains = CHAINS.filter((c) => nearOf(airport, c.id) && (!picked.length || picked.includes(c.id))).map((c) => ({ id: c.id, n: nearOf(airport, c.id) }));
    return { code: airport.code, name: airport.label, area: ringId({ ...airport, reach: NEAR_AIRPORT }), all: nearOf(airport, ""), match: chains.reduce((n, c) => n + c.n, 0), chains };
  });
}

/** How many hotels those are: of the program picked, and of all. */
export function hotelCount(airport: Airport, chain: ChainId | ""): string {
  const number = (n: number) => n.toLocaleString("en-US");
  const [all, own, programs] = [nearOf(airport, ""), chain ? nearOf(airport, chain) : 0, CHAINS.filter((c) => nearOf(airport, c.id)).length];
  const total = `${count(all, "hotel")}${programs > 1 ? ` across ${programs} programs` : ""}`;
  return `${own && programs > 1 ? `${number(own)} in ${chainName(chain as ChainId)}, of ${total}` : total}, within ${HOTEL} miles of the airport.`;
}

/** The routes to draw over a still on the start screen, in its pixels, and the airport they are from, if it is one airport's. */
export function stillOf(net: Net, view: (typeof FLIGHT_STILLS)[number]): { path: string; dots: [x: number, y: number][]; home: [x: number, y: number] | undefined } {
  const from = net.spot(view.from);
  const routes: [Airport, Airport][] = from ? net.destinations(from).map((d) => [from.airports[0]!, d.to]) : net.whole(view.airline).routes.map((leg) => [leg.from, leg.to]);
  return {
    path: routes.map(([a, b]) => `M${arc(a, b).map(([lon, lat]) => pixelOn(view, lat, lon).join(" ")).join("L")}`).join(""),
    dots: [...new Set(routes.flat())].map((a) => pixelOn(view, a.lat, a.lon)).filter(([x, y]) => x > 0 && y > 0 && x < STILL.width && y < STILL.height),
    home: from && pixelOn(view, from.airports[0]!.lat, from.airports[0]!.lon),
  };
}
