// Works out which airports each flight went between. Most flights are seen low near both. For the
// rest, the missing end comes from the same callsign on other days, then from where the aircraft
// was next or before, then from a public list of callsigns. Pure.
import type { Leg } from "./legs.ts";

export interface Airport {
  code: string;
  lat: number;
  lon: number;
  /** Flights a week that usually leave it. */
  busy?: number;
  /** How high it is above the sea. */
  feet?: number;
}

/** How the two ends are known. Only "seen" is proof that a route exists. */
export type How = "seen" | "callsign" | "aircraft" | "list";

export interface Flight {
  callsign: string;
  from: string;
  to: string;
  how: How;
  hex: string;
  reg: string;
  type: string;
  at: number;
  /** From leaving the ground to touching down, or from first to last seen where no receiver hears it on the ground. That is a minute short as a rule, and three where it was last heard at 3,000 feet or more. A timetable says about half an hour more, for the taxiing. */
  minutes?: number;
}

export type Pair = readonly [from: string, to: string];

const RAD = Math.PI / 180;
export function km(lat0: number, lon0: number, lat1: number, lon1: number): number {
  const h = Math.sin(((lat1 - lat0) * RAD) / 2) ** 2 + Math.cos(lat0 * RAD) * Math.cos(lat1 * RAD) * Math.sin(((lon1 - lon0) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const HOUR = 3600;
/** Faster than any airliner manages over a whole flight, even with the wind behind it. */
const TOO_FAST = 1200;
/** No airline flight takes longer than this many hours for its distance, even the long way round Russia. */
const longest = (far: number) => far / 500 + 2;
/** Seconds between the ground and the air, either end, that still say when it took off or landed. Lost for longer, it may have been far off: over Moscow, hours. */
const QUIET = 300;
/** An aircraft near an airport and this low is arriving or leaving. The second is above the airport, for the high ones. */
const LOW = 7000;
const ABOVE = 5000;
/** Higher than this above an airport, it may only be passing over on its way to another. */
const PASSING = 3000;
/** Feet an airliner is still up for each km left to go, at the least. Lower than that, it's landing nearer by. */
const GLIDE = 30;
/** How near that is, in km, and for one seen on the ground. */
const NEAR = 25;
const AT = 12;

const LITTLE = 10;
const MUCH = 4;

export function finder(airports: Iterable<Airport>) {
  const byCode = new Map<string, Airport>();
  const grid = new Map<string, Airport[]>();
  const cell = (lat: number, lon: number) => `${lat},${((lon + 540) % 360) - 180}`;
  for (const a of airports) {
    byCode.set(a.code, a);
    const key = cell(Math.floor(a.lat), Math.floor(a.lon));
    grid.set(key, [...(grid.get(key) ?? []), a]);
  }
  /**
   * The nearest airport the aircraft was low over, or one the callsign is known to use if that is near too. An
   * aircraft lost on the way down to a big airport can be nearer a small one, so when it was still in
   * the air (`ground` is false) a much busier airport a little further off wins.
   */
  function near(lat: number, lon: number, alt: number, ground: boolean, known: string[]): string | undefined {
    const reach = ground ? AT : NEAR;
    // Bogotá's airport is at 8,361 feet, so nothing in the air there is ever under 7,000.
    const low = (a: Airport) => ground || alt <= Math.max(LOW, (a.feet ?? 0) + ABOVE);
    for (const code of known) {
      const a = byCode.get(code);
      if (a && low(a) && km(lat, lon, a.lat, a.lon) <= 35) return code;
    }
    const found: [d: number, a: Airport][] = [];
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const a of grid.get(cell(Math.floor(lat) + i, Math.floor(lon) + j)) ?? []) {
          const d = km(lat, lon, a.lat, a.lon);
          if (d < reach && low(a)) found.push([d, a]);
        }
      }
    }
    found.sort((a, b) => a[0] - b[0]);
    const [least, nearest] = found[0] ?? [];
    if (!nearest || ground) return nearest?.code;
    return (found.find(([d, a]) => d < least! + LITTLE && (a.busy ?? 0) > (nearest.busy ?? 0) * MUCH) ?? found[0]!)[1].code;
  }
  return { byCode, near };
}

/** Puts back together a flight that was cut in two by midnight, an ocean or a gap in coverage. */
export function join(legs: Leg[]): Leg[] {
  const sorted = [...legs].sort((a, b) => (a.hex < b.hex ? -1 : a.hex > b.hex ? 1 : a.t0 - b.t0));
  const out: Leg[] = [];
  for (const leg of sorted) {
    const last = out.at(-1);
    if (last && last.hex === leg.hex && !last.ground1 && !leg.ground0 && (last.callsign === leg.callsign || !last.callsign || !leg.callsign)) {
      const gap = leg.t0 - last.t1;
      const far = km(last.lat1, last.lon1, leg.lat0, leg.lon0);
      const speed = (far / Math.max(gap, 1)) * HOUR;
      const cruising = last.alt1 > LOW && leg.alt0 > LOW;
      if ((gap < 900 && far < 300) || (cruising && gap < 14 * HOUR && speed > 450 && speed < TOO_FAST)) {
        out[out.length - 1] = { ...last, t1: leg.t1, down: leg.down, lat1: leg.lat1, lon1: leg.lon1, alt1: leg.alt1, ground1: leg.ground1, top: Math.max(last.top, leg.top), callsign: last.callsign || leg.callsign };
        continue;
      }
    }
    out.push(leg);
  }
  return out;
}

export function findEnds(legs: Leg[], airports: Iterable<Airport>, list: Map<string, Pair[]>): Flight[] {
  const { byCode, near } = finder(airports);
  /** Whether what was seen of the flight lies on the way between these two, in the right direction and in time. */
  function fits(leg: Leg, [from, to]: Pair): boolean {
    const [a, b] = [byCode.get(from), byCode.get(to)];
    if (!a || !b || from === to) return false;
    const whole = km(a.lat, a.lon, b.lat, b.lon);
    const along = km(a.lat, a.lon, leg.lat0, leg.lon0) + km(leg.lat0, leg.lon0, leg.lat1, leg.lon1) + km(leg.lat1, leg.lon1, b.lat, b.lon);
    return along < whole * 1.2 + 120 && km(leg.lat0, leg.lon0, b.lat, b.lon) > km(leg.lat1, leg.lon1, b.lat, b.lon);
  }

  const passing = (code: string | undefined, alt: number, ground: boolean) => !!code && !ground && alt > (byCode.get(code)!.feet ?? 0) + PASSING;
  const reaches = (code: string, lat: number, lon: number, alt: number) => {
    const a = byCode.get(code);
    return !!a && km(lat, lon, a.lat, a.lon) * GLIDE < alt - (a.feet ?? 0);
  };
  const rows = join(legs).map((leg) => {
    const known = list.get(leg.callsign) ?? [];
    const from = near(leg.lat0, leg.lon0, leg.alt0, leg.ground0, known.map((p) => p[0]));
    const to = near(leg.lat1, leg.lon1, leg.alt1, leg.ground1, known.map((p) => p[1]));
    // Last seen well above a small airport, on a flight that the list has going to another it could reach from there.
    const [over0, over1] = [passing(from, leg.alt0, leg.ground0), passing(to, leg.alt1, leg.ground1)];
    if ((over0 || over1) && !known.some((p) => p[0] === from && p[1] === to)) {
      const listed = known.filter((p) => (!from || p[0] === from || (over0 && reaches(p[0], leg.lat0, leg.lon0, leg.alt0))) && (!to || p[1] === to || (over1 && reaches(p[1], leg.lat1, leg.lon1, leg.alt1))) && fits(leg, p));
      if (listed.length) return { leg, from: over0 && !listed.some((p) => p[0] === from) ? undefined : from, to: over1 && !listed.some((p) => p[1] === to) ? undefined : to };
    }
    return { leg, from, to };
  });

  /** Two flights stuck together with a stop between them unseen, or a position from another aircraft. */
  const impossible = ({ t0, t1 }: Leg, from: string, to: string) => {
    const [a, b] = [byCode.get(from)!, byCode.get(to)!];
    const far = km(a.lat, a.lon, b.lat, b.lon);
    const hours = Math.max(t1 - t0, 1) / HOUR;
    return far / hours > TOO_FAST || hours > longest(far);
  };
  const learned = new Map<string, Map<string, Pair>>();
  for (const { leg, from, to } of rows) {
    if (!from || !to || from === to || !leg.callsign || impossible(leg, from, to)) continue;
    const pairs = learned.get(leg.callsign) ?? new Map<string, Pair>();
    learned.set(leg.callsign, pairs.set(`${from}-${to}`, [from, to]));
  }

  const flights: Flight[] = [];
  rows.forEach(({ leg, from, to }, i) => {
    const { callsign, hex, reg, type, t0, t1, up, down } = leg;
    if (!callsign) return;
    const add = ([a, b]: Pair, how: How) => {
      if (a === b) return;
      const whole = how === "seen" && up - t0 <= QUIET && t1 - down <= QUIET;
      flights.push({ callsign, from: a, to: b, how, hex, reg, type, at: t0, ...(whole && { minutes: Math.round((down - up) / 60) }) });
    };
    if (from && to) {
      if (impossible(leg, from, to)) return;
      return add([from, to], "seen");
    }
    const only = (pairs: Iterable<Pair>): Pair | undefined => {
      const left = [...new Map([...pairs].filter((p) => (!from || p[0] === from) && (!to || p[1] === to) && fits(leg, p)).map((p) => [p.join("-"), p])).values()];
      return left.length === 1 ? left[0] : undefined;
    };
    const own = only(learned.get(callsign)?.values() ?? []);
    if (own) return add(own, "callsign");
    const [before, after] = [rows[i - 1], rows[i + 1]];
    const start = from ?? (before && before.leg.hex === hex && t0 - before.leg.t1 < 20 * HOUR ? before.to : undefined);
    const end = to ?? (after && after.leg.hex === hex && after.leg.t0 - t1 < 20 * HOUR ? after.from : undefined);
    if ((from || to) && start && end && fits(leg, [start, end])) return add([start, end], "aircraft");
    const listed = only(list.get(callsign) ?? []);
    if (listed) add(listed, "list");
  });

  // A flight whose signal dropped out twice can still appear as two.
  const seen = new Map<string, number>();
  return flights.sort((a, b) => a.at - b.at).filter((f) => {
    const key = `${f.callsign} ${f.from} ${f.to}`;
    const last = seen.get(key);
    if (last !== undefined && f.at - last < 6 * HOUR) return false;
    seen.set(key, f.at);
    return true;
  });
}
