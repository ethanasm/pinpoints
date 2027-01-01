// Counts a week's flights by airline and route, leaving out everything that isn't an airline's
// passenger flight. Pure.
import type { Alliance } from "../../shared/flights.ts";
import type { Flight, Pair } from "./ends.ts";
import { REGIONAL, type Sales } from "./sold.ts";
import { dayIn } from "./weeks.ts";

/** data/airlines.json, kept by hand. */
export interface Airlines {
  /** Passenger airlines: callsign code to name, two-letter code and other names people search for. */
  airlines: Record<string, [name: string, iata: string, ...also: string[]]>;
  /** Airlines sold under another's name, by code, or by a pattern for some of their flight numbers. */
  same: Record<string, string>;
  /** Callsign codes that are not passenger airlines, by why. */
  not: Record<string, string>;
  /** Airlines that also fly freight: the flight numbers they use for it, and the aircraft types they only have as freighters. */
  freight: Record<string, { numbers?: string; types?: string }>;
  /** Routes the tracking gets wrong, as "SFO-VIE AIC". */
  wrong: string[];
  /** Who is in which alliance now, from the alliances' own sites on 2027-01-01. Airlines they have suspended or only announced aren't. */
  alliances: Record<Alliance, string[]>;
}

export interface Tally {
  /** "SFO-NRT UAL" to flights a day, Monday first. */
  routes: Map<string, number[]>;
  /** How long those seen at both ends were in the air, in minutes. */
  minutes: Map<string, number[]>;
  /** Routes that exist: a flight was seen at both ends, or the way back exists and enough else points to it. */
  proven: Set<string>;
  /** Callsign codes in no list, and how many airliner flights each had. */
  unknown: Map<string, number>;
  freight: number;
  /** Regional flights left out, because nothing says which airline sold them. */
  unsold: number;
}

/** Aircraft big enough that an unknown operator of them may be an airline. */
const AIRLINER = /^(?:A[1-3]\d[A-Z0-9]|B7\w\w|B3[789XJ]M|BCS\d|E1[3-9]\w|E[27]\w\w|CRJ[79X]|AT[4-7]\w|DH8D|C9\w\w|SU95|AJ27|MD\d\d)$/;

/** Aircraft that carry only freight, whoever flies them. */
const FREIGHTERS = new Set(["MD11", "A3ST", "B74S", "B742", "B743", "B721", "B722", "DC10", "DC87", "A124", "IL76", "AN12", "AN26", "C5M", "C17"]);

/** Aircraft of passenger airlines that fly freight: those that mostly use freight flight numbers. */
export function freighters(flights: Flight[], freight: Airlines["freight"]): { isFreight: (f: Flight) => boolean } {
  const rules = new Map(Object.entries(freight).map(([code, { numbers, types }]) => [code, { numbers: numbers ? new RegExp(`^(?:${numbers})$`) : undefined, types: new Set(types?.split(" ")) }]));
  const byNumber = (f: Flight) => rules.get(f.callsign.slice(0, 3))?.numbers?.test(f.callsign.slice(3)) ?? false;
  const planes = new Map<string, [freight: number, all: number]>();
  for (const f of flights) {
    const count = planes.get(f.hex) ?? [0, 0];
    count[1]++;
    if (byNumber(f)) count[0]++;
    planes.set(f.hex, count);
  }
  return {
    isFreight: (f) => {
      const [some, all] = planes.get(f.hex) ?? [0, 1];
      return FREIGHTERS.has(f.type) || byNumber(f) || some / all > 0.5 || !!rules.get(f.callsign.slice(0, 3))?.types.has(f.type);
    },
  };
}

export function tally(monday: string, flights: Flight[], lon: (airport: string) => number, lists: Airlines, sales: Pick<Sales, "majorOf">, list: Map<string, Pair[]>): Tally {
  const patterns = Object.entries(lists.same).filter(([code]) => code.length > 3).map(([code, to]) => [new RegExp(`^${code}$`), to] as const);
  const { isFreight } = freighters(flights, lists.freight);
  const wrong = new Set(lists.wrong);
  const out: Tally = { routes: new Map(), minutes: new Map(), proven: new Set(), unknown: new Map(), freight: 0, unsold: 0 };
  const listed = new Set<string>();
  /** Flights placed by where the aircraft was next or before. */
  const followed = new Map<string, number>();
  for (const f of flights) {
    const day = dayIn(monday, f.at, lon(f.from));
    if (day === undefined) continue;
    const code = f.callsign.slice(0, 3);
    if (code in lists.not) continue;
    if (isFreight(f)) {
      out.freight++;
      continue;
    }
    const major = sales.majorOf(f.callsign, f.reg, f.from, f.to);
    if (!major && code in REGIONAL && !(code in lists.same)) {
      out.unsold++;
      continue;
    }
    const airline = major ?? lists.same[code] ?? patterns.find(([p]) => p.test(f.callsign))?.[1] ?? code;
    if (!lists.airlines[airline]) {
      if (AIRLINER.test(f.type)) out.unknown.set(airline, (out.unknown.get(airline) ?? 0) + 1);
      continue;
    }
    const key = `${f.from}-${f.to} ${airline}`;
    if (wrong.has(key)) continue;
    const days = out.routes.get(key) ?? [0, 0, 0, 0, 0, 0, 0];
    days[day]!++;
    out.routes.set(key, days);
    if (f.how === "seen") out.proven.add(key);
    if (f.minutes) out.minutes.set(key, [...(out.minutes.get(key) ?? []), f.minutes]);
    if (f.how === "aircraft") followed.set(key, (followed.get(key) ?? 0) + 1);
    if (f.how !== "seen" && list.get(f.callsign)?.some(([a, b]) => a === f.from && b === f.to)) listed.add(key);
  }
  // Airlines fly back the way they came, so a route in the public list is believed when flights both
  // ways were tracked and fit it. Checked on four days of flights seen at both ends: of 26,234 routes
  // the list gave both ways, 26 weren't flown. Many big airports have no receiver near them
  // (Cairo, Jeddah, Bali, Los Cabos), so without this they would have no flights at all.
  // When the way back was seen at both ends, aircraft that turned up at the other airport three times
  // that week are enough too. That finds flights lost over the sea, such as Maui to Las Vegas.
  const seen = new Set(out.proven);
  for (const key of new Set([...listed, ...followed.keys()])) {
    const [route, airline] = key.split(" ") as [string, string];
    const [from, to] = route.split("-");
    const back = `${to}-${from} ${airline}`;
    if (seen.has(back) ? listed.has(key) || followed.get(key)! >= 3 : listed.has(key) && listed.has(back)) out.proven.add(key);
  }
  return out;
}
