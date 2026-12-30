// Finds airlines, airports, cities and routes from what's typed in the one search box. Pure.
import { ALSO, CITIES } from "../../../shared/airports.ts";
import { searchKey } from "../../../shared/text.ts";
import type { Airline, Net, Spot } from "./net.ts";
import { START, type View } from "./view.ts";
import { count } from "./words.ts";

export interface Hit {
  kind: "airport" | "airline" | "route";
  title: string;
  sub: string;
  right: string;
  go: View;
}

interface Entry {
  spot?: Spot;
  airline?: Airline;
  codes: string[];
  names: string[];
  /** Every word it can be found by, each after a space. */
  words: string;
  weight: number;
}

const NONSTOP_NONE = "No nonstop";

export type FlightIndex = Entry[];

const CITY_ALSO: Record<string, string[]> = { NYC: ["NY", "New York City"], QLA: ["LA"], WAS: ["DC", "Washington DC"], QBA: ["SF", "Bay Area"], QMX: ["CDMX"], RIO: ["Rio"] };

export function buildFlightIndex(net: Net): FlightIndex {
  const out: FlightIndex = [];
  const inCity = new Map(CITIES.flatMap(([, name, airports]) => Object.keys(airports).map((a) => [a, name] as const)));
  const add = (what: { spot?: Spot; airline?: Airline }, codes: string[], names: string[], where: string, weight: number) => {
    const keys = [...new Set(names.map(searchKey).filter(Boolean))];
    out.push({ ...what, codes: codes.map((c) => c.toLowerCase()), names: keys, words: ` ${[...codes.map((c) => c.toLowerCase()), ...keys, searchKey(where)].join(" ")}`, weight });
  };
  const flown = new Map<Airline, number>();
  for (const airport of net.airports.values()) {
    const spot = net.spot(airport.code)!;
    const legs = net.legs(spot);
    for (const leg of legs) flown.set(leg.airline, (flown.get(leg.airline) ?? 0) + leg.n);
    add({ spot }, [airport.code], [airport.label, airport.city, inCity.get(airport.code) ?? "", ...(ALSO[airport.code] ?? [])], airport.country, Math.log10(legs.reduce((n, leg) => n + leg.n, 0) + 1));
  }
  for (const [code, spot] of net.cities) {
    const legs = net.legs(spot);
    // Just ahead of the city's biggest airport.
    add({ spot }, [code], [spot.label, ...(CITY_ALSO[code] ?? [])], spot.airports[0]!.country, Math.log10(legs.reduce((n, leg) => n + leg.n, 0) + 1) + 0.4);
  }
  for (const [airline, n] of flown) add({ airline }, [airline.code, airline.iata], [airline.name, ...airline.also], "", Math.log10(n + 1) + 0.3);
  return out;
}

/** How well an entry answers: 0 is not at all, 5 is its code or whole name. */
function fit(entry: Entry, q: string): number {
  if (!q || !q.split(" ").every((word) => entry.words.includes(` ${word}`))) return 0;
  if (entry.codes[0] === q || entry.names.includes(q)) return 5;
  // Two letters are an airline's code to some and the start of a name to most.
  if (entry.codes.includes(q)) return 4;
  if (entry.names[0]!.startsWith(q)) return 4;
  return entry.names.some((n) => n.startsWith(q)) ? 3 : entry.names.some((n) => ` ${n}`.includes(` ${q}`)) ? 2 : 1;
}

function rank(index: FlightIndex, q: string, only?: "spot" | "airline"): { entry: Entry; tier: number }[] {
  return index
    .flatMap((entry) => { const tier = only && !entry[only] ? 0 : fit(entry, q); return tier ? [{ entry, tier }] : []; })
    .sort((a, b) => b.tier * 1.5 + b.entry.weight - (a.tier * 1.5 + a.entry.weight) || (a.entry.words < b.entry.words ? -1 : 1));
}

const placesFrom = (net: Net, spot: Spot, airline = "") => new Set(net.legs(spot, airline).map((leg) => leg.to)).size;

export function spotHit(net: Net, spot: Spot, chain: View["chain"]): Hit {
  const n = placesFrom(net, spot);
  const many = spot.airports.length > 1;
  return { kind: "airport", title: spot.label, sub: many ? `All airports. ${spot.airports.map((a) => a.code).join(", ")}` : `${spot.code}, ${spot.airports[0]!.country}`, right: n ? count(n, "destination") : "No tracked flights", go: { ...START, chain, from: spot.code } };
}

export function airlineHit(net: Net, airline: Airline, chain: View["chain"], from?: Spot): Hit {
  if (from) return { kind: "airline", title: `${airline.name} from ${from.label}`, sub: "Airline from one airport", right: count(placesFrom(net, from, airline.code), "destination"), go: { ...START, chain, airline: airline.code, from: from.code } };
  return { kind: "airline", title: airline.name, sub: airline.iata ? `Airline, ${airline.iata}` : "Airline", right: count(net.whole(airline.code).airports.length, "airport"), go: { ...START, chain, airline: airline.code } };
}

export function routeHit(net: Net, from: Spot, to: Spot, chain: View["chain"]): Hit {
  const n = new Set(net.between(from, to).flatMap((pair) => pair.legs.map((leg) => leg.airline))).size;
  return { kind: "route", title: `${from.label} to ${to.label}`, sub: "Route", right: n ? count(n, "airline") : NONSTOP_NONE, go: { ...START, chain, from: from.code, to: to.code } };
}

const overlap = (a: Spot, b: Spot) => a.airports.some((x) => b.airports.includes(x));

/** Routes between the best matches for two names, those with nonstop flights first. */
function routes(net: Net, index: FlightIndex, left: string, right: string, chain: View["chain"], least = 1): Hit[] {
  const pick = (q: string, n: number) => rank(index, q, "spot").filter((r) => r.tier >= least).slice(0, n).map((r) => r.entry.spot!);
  const froms = pick(left, 2);
  const tos = right ? pick(right, 5) : [];
  const hits = froms.flatMap((from) => tos.flatMap((to) => (overlap(from, to) ? [] : [routeHit(net, from, to, chain)])));
  return hits.sort((a, b) => Number(b.right !== NONSTOP_NONE) - Number(a.right !== NONSTOP_NONE));
}

/** The busiest routes from a place, for when only its name is typed. */
export function busiest(net: Net, from: Spot, chain: View["chain"], limit: number): Hit[] {
  return net.destinations(from).slice(0, limit).map((d) => routeHit(net, from, { code: d.to.code, label: d.to.label, airports: [d.to] }, chain));
}

/** Each once. A city and its main airport can share a name, and then a route to either reads the same. */
function unique(hits: Hit[]): Hit[] {
  const seen = new Set<string>();
  return hits.filter((h) => {
    const key = h.kind === "airport" ? h.go.from : h.title;
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * What to offer. `now` is what's already picked: after an airport the text is most likely where to go
 * from there, and after an airline it can be where from.
 */
export function searchFlights(net: Net, index: FlightIndex, text: string, now: View, limit = 8): Hit[] {
  const { chain } = now;
  // "SFO to Tokyo", "SFO-NRT", "from San Francisco to Tokyo". searchKey() would lose the marks between.
  const [, left, right] = /^\s*(?:from\s+)?(.+?)\s*(?:\s+to(?:\s+|$)|[-–—→>/])\s*(.*)$/i.exec(text) ?? [];
  if (left !== undefined) {
    const found = routes(net, index, searchKey(left), searchKey(right!), chain);
    if (found.length) return unique(found).slice(0, limit);
  }
  const q = searchKey(text);
  if (!q) return [];
  const onward = now.from && !now.to ? net.spot(now.from) : undefined;
  if (onward && /^to ./.test(q)) return searchFlights(net, index, text.replace(/^\s*to\s+/i, ""), now, limit);
  const all = rank(index, q);
  const sure = Math.max(0, ...all.map((r) => r.tier));
  // An airline called United isn't a reason to list the United States.
  const best = all.filter(({ entry, tier }) => (tier > 1 || sure < 5) && (tier > 3 || !entry.spot || placesFrom(net, entry.spot)));

  const hits: Hit[] = [];
  if (onward) {
    for (const { entry, tier } of best.slice(0, 5)) {
      const route = entry.spot && !overlap(onward, entry.spot) ? routeHit(net, onward, entry.spot, chain) : undefined;
      // Somewhere it doesn't fly is only worth offering when that is clearly what was typed.
      if (route && (route.right !== NONSTOP_NONE || tier > 4 || entry === best[0]!.entry)) hits.push(route);
      if (entry.airline && placesFrom(net, onward, entry.airline.code)) hits.push(airlineHit(net, entry.airline, chain, onward));
    }
  }
  const airline = now.airline && !now.from ? net.airlines.get(now.airline) : undefined;
  if (airline) for (const { entry } of best.slice(0, 3)) if (entry.spot && placesFrom(net, entry.spot, airline.code)) hits.push(airlineHit(net, airline, chain, entry.spot));

  // "sfo tokyo", "united sfo": two names with nothing between, when they aren't one name.
  const words = q.split(" ");
  if (words.length > 1 && (best[0]?.tier ?? 0) < 4) {
    for (let i = 1; i < words.length; i++) {
      const [a, b] = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
      const start = rank(index, a)[0];
      if (!start || start.tier < 4) continue;
      const end = rank(index, b).filter((r) => r.tier >= 3).slice(0, 4);
      for (const { entry } of end) {
        const spot = start.entry.spot ?? entry.spot;
        const flown = start.entry.airline ?? entry.airline;
        if (flown && spot && placesFrom(net, spot, flown.code)) hits.push(airlineHit(net, flown, chain, spot));
        else if (start.entry.spot && entry.spot && !overlap(start.entry.spot, entry.spot)) hits.push(routeHit(net, start.entry.spot, entry.spot, chain));
      }
    }
  }
  for (const { entry } of best.slice(0, limit)) hits.push(entry.spot ? spotHit(net, entry.spot, chain) : airlineHit(net, entry.airline!, chain));
  // An airport alone: show that routes can be searched too.
  const top = best[0];
  if (!onward && !airline && top?.entry.spot && top.tier >= 3) hits.splice(Math.min(hits.length, 5), 0, ...busiest(net, top.entry.spot, chain, 2));
  return unique(hits).slice(0, limit);
}
