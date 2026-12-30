// The network of flights: who flies where from every airport. Pure once loaded, so it can be tested without a page.
import { CITIES, cityOf } from "../../../shared/airports.ts";
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import type { AirportSpots, NearFile, RoutesFile } from "../../../shared/packed.ts";

export interface Airport {
  code: string;
  /** "Tokyo", and "Tokyo Narita" where a city has more than one. */
  city: string;
  label: string;
  country: string;
  lat: number;
  lon: number;
  /** Percent of its usual flights that were tracked, or -1 when that can't be said. */
  share: number;
  /** Hotels of each chain within 40 miles, in the order of CHAINS. */
  near: number[];
  /** The place to open on the hotel side, if one has its name. */
  place: string;
}

export interface Airline {
  code: string;
  name: string;
  iata: string;
  also: string[];
}

/** One airline from one airport to another. `n` is flights a week, or 0 when too few were tracked to say how many. */
export interface Leg {
  from: Airport;
  to: Airport;
  airline: Airline;
  n: number;
  quiet: number;
}

/** An airport, or all the airports of a city. */
export interface Spot {
  code: string;
  label: string;
  airports: Airport[];
}

export interface Destination {
  to: Airport;
  /** Most flights first. */
  legs: Leg[];
  n: number;
}

export interface OneStop {
  airline: Airline;
  hub: Airport;
  first: number;
  then: number;
}

const sum = (legs: Leg[]) => legs.reduce((n, leg) => n + leg.n, 0);
const country = new Intl.DisplayNames("en", { type: "region", style: "short", fallback: "code" });
const COUNTRY: Record<string, string> = { HK: "Hong Kong", MO: "Macau", PS: "Palestine", CD: "DR Congo", CG: "Republic of the Congo", BA: "Bosnia", US: "United States", GB: "United Kingdom" };
/** One way with this few of the flights tracked the other way isn't a count, it's a gap. */
const LOPSIDED = 0.4;

export class Net {
  readonly airports = new Map<string, Airport>();
  readonly airlines = new Map<string, Airline>();
  readonly cities = new Map<string, Spot>();
  /** The first and last day of the week shown. */
  readonly from: string;
  readonly to: string;
  private out = new Map<string, Leg[]>();

  constructor(routes: RoutesFile, spots: AirportSpots, near: NearFile) {
    [this.from, this.to] = routes.week;
    for (const [code, city, label, cc, lat, lon, share] of spots.airports) {
      const row = near[code] ?? [];
      const place = row.at(-1);
      this.airports.set(code, { code, city, label, country: COUNTRY[cc] ?? country.of(cc) ?? cc, lat, lon, share, near: CHAINS.map((_, i) => Number(row[i] ?? 0)), place: typeof place === "string" ? place : "" });
    }
    const airlines = routes.airlines.map(([code, name, iata, ...also]): Airline => ({ code: code!, name: name!, iata: iata!, also }));
    for (const airline of airlines) this.airlines.set(airline.code, airline);
    const legs = new Map<string, Leg>();
    routes.routes.forEach((rows, i) => {
      const from = this.airports.get(routes.codes[i]!)!;
      for (const [airline, ...stops] of rows) {
        let at = 0;
        for (let j = 0; j < stops.length; j += 3) {
          at += stops[j]!;
          const to = this.airports.get(routes.codes[at]!)!;
          legs.set(`${from.code}${to.code}${airline}`, { from, to, airline: airlines[airline!]!, n: stops[j + 1]!, quiet: stops[j + 2]! });
        }
      }
    });
    for (const [key, leg] of legs) {
      const back = legs.get(`${leg.to.code}${leg.from.code}${key.slice(6)}`);
      if (back?.n && leg.n < back.n * LOPSIDED && back.n > 4) leg.n = 0;
    }
    for (const leg of legs.values()) {
      const list = this.out.get(leg.from.code);
      if (list) list.push(leg);
      else this.out.set(leg.from.code, [leg]);
    }
    for (const list of this.out.values()) list.sort((a, b) => b.n - a.n);
    for (const [code, label, airports] of CITIES) {
      const all = Object.keys(airports).flatMap((a) => (this.out.has(a) ? [this.airports.get(a)!] : []));
      if (all.length > 1) this.cities.set(code, { code, label, airports: all });
    }
  }

  /** The airport or city with this code. */
  spot(code: string): Spot | undefined {
    const airport = this.airports.get(code);
    return airport ? { code, label: airport.label, airports: [airport] } : this.cities.get(code);
  }

  legs({ airports }: Spot, airline = ""): Leg[] {
    const own = new Set(airports);
    return airports.flatMap((a) => (this.out.get(a.code) ?? []).filter((leg) => !own.has(leg.to) && (!airline || leg.airline.code === airline)));
  }

  /** Where the flights from here go, busiest first. */
  destinations(from: Spot, airline = ""): Destination[] {
    const by = new Map<Airport, Leg[]>();
    for (const leg of this.legs(from, airline)) by.set(leg.to, [...(by.get(leg.to) ?? []), leg]);
    return [...by].map(([to, legs]) => ({ to, legs: legs.sort((a, b) => b.n - a.n), n: sum(legs) })).sort((a, b) => b.n - a.n || (a.to.label < b.to.label ? -1 : 1));
  }

  airlinesFrom(from: Spot): { airline: Airline; places: number; n: number }[] {
    const by = new Map<Airline, Leg[]>();
    for (const leg of this.legs(from)) by.set(leg.airline, [...(by.get(leg.airline) ?? []), leg]);
    return [...by].map(([airline, legs]) => ({ airline, places: new Set(legs.map((leg) => leg.to)).size, n: sum(legs) })).sort((a, b) => b.n - a.n || b.places - a.places);
  }

  /** Nonstop flights between two places, by pair of airports, busiest first. */
  between(from: Spot, to: Spot, airline = ""): { from: Airport; to: Airport; legs: Leg[]; n: number }[] {
    const ends = new Set(to.airports);
    const by = new Map<string, Leg[]>();
    for (const leg of this.legs(from, airline)) if (ends.has(leg.to)) by.set(leg.from.code + leg.to.code, [...(by.get(leg.from.code + leg.to.code) ?? []), leg]);
    return [...by.values()].map((legs) => ({ from: legs[0]!.from, to: legs[0]!.to, legs: legs.sort((a, b) => b.n - a.n), n: sum(legs) })).sort((a, b) => b.n - a.n);
  }

  /** Ways there with one change, on one airline, that don't go far out of the way. */
  oneStop(from: Spot, to: Spot, airline = ""): OneStop[] {
    if (sharedCity(from, to)) return [];
    const [a, b] = [from.airports[0]!, to.airports[0]!];
    const direct = distance(a, b);
    const ends = new Set(to.airports);
    const best = new Map<string, OneStop & { far: number }>();
    for (const leg of this.legs(from, airline)) {
      if (!leg.n) continue;
      const far = distance(a, leg.to) + distance(leg.to, b);
      if (far > direct * 1.4 + 800) continue;
      for (const next of this.out.get(leg.to.code) ?? []) {
        if (next.airline !== leg.airline || !next.n || !ends.has(next.to)) continue;
        const key = `${leg.airline.code}${leg.to.code}`;
        const now = best.get(key) ?? { airline: leg.airline, hub: leg.to, first: 0, then: 0, far };
        // The busiest pair, where a city has several airports.
        if (Math.min(leg.n, next.n) > Math.min(now.first, now.then)) best.set(key, { ...now, first: leg.n, then: next.n });
      }
    }
    return [...best.values()].sort((x, y) => Math.min(y.first, y.then) - Math.min(x.first, x.then) || x.far - y.far).map(({ far: _, ...stop }) => stop);
  }

  /** Whether an airline has flights from here. Where it only lands, its page there would be empty. */
  leaves(airline: string, from: string): boolean {
    return !!this.out.get(from)?.some((leg) => leg.airline.code === airline);
  }

  /** Every airport an airline flies to, those it flies to the most places from first, and each of its routes once. */
  whole(airline: string): { airports: { airport: Airport; places: number }[]; routes: Leg[] } {
    const airports: { airport: Airport; places: number }[] = [];
    const routes: Leg[] = [];
    for (const [code, legs] of this.out) {
      const own = legs.filter((leg) => leg.airline.code === airline);
      if (!own.length) continue;
      airports.push({ airport: this.airports.get(code)!, places: own.length });
      // Each pair once, whichever way it's flown.
      routes.push(...own.filter((leg) => leg.from.code < leg.to.code || !this.out.get(leg.to.code)?.some((back) => back.to === leg.from && back.airline === leg.airline)));
    }
    // A few long routes go one way only, and then an airport can have arrivals alone.
    const listed = new Set(airports.map((a) => a.airport));
    for (const { to } of routes) if (!listed.has(to)) airports.push({ airport: to, places: 0 }), listed.add(to);
    return { airports: airports.sort((a, b) => b.places - a.places || (a.airport.label < b.airport.label ? -1 : 1)), routes };
  }
}

export const overlap = (a: Spot, b: Spot) => a.airports.some((x) => b.airports.includes(x));

/** Kilometres over the globe. The hotel side's sum is only good for neighbours. */
export function distance(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const chainAt = (chain: ChainId) => CHAINS.findIndex((c) => c.id === chain);
export const nearOf = (airport: Airport, chain: ChainId | "") => (chain ? airport.near[chainAt(chain)]! : airport.near.reduce((a, b) => a + b, 0));

/** The city both of these are airports of. Flights between them are left out of the data. */
export function sharedCity(from: Spot, to: Spot): string | undefined {
  const city = cityOf(from.airports[0]!.code);
  return city === cityOf(to.airports[0]!.code) ? city : undefined;
}

/** Hotels near a city's airports overlap, so take the airport with the most rather than add them up. */
export const bestNear = (spot: Spot) => [...spot.airports].sort((a, b) => nearOf(b, "") - nearOf(a, ""))[0]!;
