// Where to go by several things at once: hotel programs, an airline or an alliance, time in the air, and from one or
// two places. Pure. web/src/explore/ shows it.
//
// Any of the programs will do, and everything else asked has to hold, for the flights of each traveler by themselves.
// What the data can't say is never taken for a yes: a place that only may fit is counted apart.
import { CITIES } from "../../../shared/airports.ts";
import type { ChainId } from "../../../shared/chains.ts";
import type { Alliance } from "../../../shared/flights.ts";
import type { FiltersFile, RoutesFile } from "../../../shared/packed.ts";
import { nearOf, type Airport, type Leg, type Net, type Spot } from "./net.ts";

/** What the flights file leaves out. Made from null when filters.json is missing or doesn't belong to the same routes, and then there is nothing to filter by. */
export class Extra {
  /** False when no flight time, or no alliance, is known at all. Its filter isn't to be offered then. */
  readonly times: boolean;
  readonly alliances: boolean;
  private took = new Map<string, number>();
  private members = new Map<string, Set<string>>();

  constructor({ codes, airlines, routes }: Pick<RoutesFile, "codes" | "airlines" | "routes">, file: FiltersFile | null) {
    const { minutes } = file ?? {};
    const same = Array.isArray(minutes) && minutes.length === routes.length && routes.every((rows, i) => minutes[i]!.length === rows.length && rows.every((row, j) => minutes[i]![j]!.length * 3 === row.length - 1));
    if (same) {
      routes.forEach((rows, i) => rows.forEach(([airline, ...stops], j) => {
        let at = 0;
        minutes[i]![j]!.forEach((took, k) => {
          at += stops[k * 3]!;
          if (took > 0) this.took.set(`${codes[i]}${codes[at]}${airlines[airline!]![0]}`, took);
        });
      }));
    }
    for (const [alliance, codes] of Object.entries(file?.alliances ?? {})) this.members.set(alliance, new Set(codes));
    this.times = this.took.size > 0;
    this.alliances = this.members.size > 0;
  }

  /** Usual minutes in the air, or nothing when too few of these flights were seen whole. */
  minutes = ({ from, to, airline }: Leg): number | undefined => this.took.get(from.code + to.code + airline.code);
  isIn = (airline: string, alliance: Alliance): boolean => this.members.get(alliance)?.has(airline) ?? false;
}

export interface Asked {
  /** One place to leave from, or one for each traveler. */
  from: Spot[];
  /** Hotels of any of these within reach of where someone lands. None asks for nothing. */
  chains?: ChainId[];
  airline?: string;
  alliance?: Alliance;
  /** The most minutes in the air, itself included, for each traveler, on the way there. The way back can take an hour more or less. */
  most?: number;
}

/** One traveler's flights from one airport to another that fit, busiest first. `n` is flights a week, 0 when too few were tracked to say. */
export interface Way {
  from: Airport;
  to: Airport;
  legs: Leg[];
  n: number;
}

/** An airport, or a city when it has several. Its code is one that `Net.spot` knows. */
export interface Place {
  code: string;
  label: string;
  /** In the order of `from`, each traveler's ways there. They may land at different airports. */
  ways: Way[][];
  /** Each airport someone lands at, with the asked programs' hotels near it. Those near two are in both, so never add them up. */
  airports: { airport: Airport; hotels: number }[];
}

export interface Explored {
  places: Place[];
  /** Places that would fit if flights whose time isn't known were short enough. Say so, and don't show them as fitting. A place that fits by other flights is only in `places`, without these. */
  untimed: Place[];
  /** What was asked but left out, because this copy of the data has nothing to tell by. Never show these as applied. */
  ignored: ("alliance" | "most")[];
}

const CITY = new Map(CITIES.flatMap(([code, label, airports]) => Object.keys(airports).map((a) => [a, { code, label }])));
const placeOf = (airport: Airport) => CITY.get(airport.code) ?? airport;
const sum = (legs: Leg[]) => legs.reduce((n, leg) => n + leg.n, 0);

function waysOf(legs: Leg[]): Way[] {
  const by = new Map<string, Leg[]>();
  for (const leg of legs) by.set(leg.from.code + leg.to.code, [...(by.get(leg.from.code + leg.to.code) ?? []), leg]);
  return [...by.values()].map((legs) => ({ from: legs[0]!.from, to: legs[0]!.to, legs: legs.sort((a, b) => b.n - a.n), n: sum(legs) })).sort((a, b) => b.n - a.n);
}

export function explore(net: Net, extra: Extra, { from, chains = [], airline, ...asked }: Asked): Explored {
  const out: Explored = { places: [], untimed: [], ignored: [] };
  const alliance = extra.alliances ? asked.alliance : undefined;
  const most = extra.times ? asked.most : undefined;
  if (asked.alliance && !alliance) out.ignored.push("alliance");
  if (asked.most !== undefined && most === undefined) out.ignored.push("most");
  /** Nobody needs to fly to the city they start in. */
  const homes = new Set(from.flatMap((spot) => spot.airports.map((a) => placeOf(a).code)));
  const travelers = from.map((spot) => {
    const to = new Map<string, { sure: Leg[]; maybe: Leg[] }>();
    for (const leg of net.legs(spot, airline)) {
      const { code } = placeOf(leg.to);
      if (homes.has(code) || (alliance && !extra.isIn(leg.airline.code, alliance))) continue;
      const took = most === undefined ? 0 : extra.minutes(leg);
      if (took !== undefined && took > most!) continue;
      const legs = to.get(code) ?? { sure: [], maybe: [] };
      legs[took === undefined ? "maybe" : "sure"].push(leg);
      to.set(code, legs);
    }
    return to;
  });
  const hotels = (airport: Airport) => chains.reduce((n, chain) => n + nearOf(airport, chain), 0);
  /** The place as these flights reach it, or nothing when a traveler has none or there is no hotel where anyone lands. */
  const place = (code: string, legs: Leg[][]): Place | undefined => {
    if (!legs.every((list) => list.length)) return undefined;
    const airports = [...new Set(legs.flat().map((leg) => leg.to))].map((airport) => ({ airport, hotels: hotels(airport) })).sort((a, b) => b.hotels - a.hotels);
    if (chains.length && !airports[0]!.hotels) return undefined;
    const { airport } = airports[0]!;
    // A city only one of whose airports has flights goes by that airport.
    return { code: net.cities.has(code) ? code : airport.code, label: airports.length > 1 ? placeOf(airport).label : airport.label, ways: legs.map(waysOf), airports };
  };
  for (const code of travelers[0]?.keys() ?? []) {
    const legs = travelers.map((to) => to.get(code) ?? { sure: [], maybe: [] });
    const fits = place(code, legs.map((l) => l.sure));
    const may = fits ? undefined : place(code, legs.map((l) => [...l.sure, ...l.maybe]));
    if (fits) out.places.push(fits);
    else if (may) out.untimed.push(may);
  }
  // Busiest first, by the traveler with the fewest flights there.
  const least = (p: Place) => Math.min(...p.ways.map((ways) => ways.reduce((n, way) => n + way.n, 0)));
  for (const list of [out.places, out.untimed]) list.sort((a, b) => least(b) - least(a) || (a.label < b.label ? -1 : 1));
  return out;
}
