// Did a partial run look where a hotel is? Pure functions: no network, no clock.
//
// The Hilton scraper asks for one state or city at a time, and Hilton answers with at most 150
// hotels, the ones nearest the middle. So since mid 2026 a run has all of Colorado but only the
// middle of Texas, and any page that fails leaves a hole. A hotel that is missing from a run has
// only gone if the run listed the hotels around it.
import type { Run, Sighting } from "./atp.ts";
import { metres } from "./merge.ts";

/**
 * The most hotels Hilton gives for one page. A state known to have this many is never taken as
 * whole. The number listed can't settle it: one unreadable record would make a full page look short.
 */
export const PAGE = 150;
/** Countries that are asked for by state. In the others each city is a page, and any can be missing. */
const BY_STATE = new Set(["US", "CA"]);
const NEAREST = 8;
const NEAR = 100_000;
const FEWEST = 3;
/** Of the hotels around it. Not all, because some of those may have closed too. */
const NEARBY_SHARE = 0.75;
const STATE_SHARE = 0.9;
const SMALLEST_STATE = 5;

type Point = [lon: number, lat: number];
type Placed = Sighting & { lat: number; lon: number };

const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Whether `p` is inside the outline of the points: not beyond all of them in some direction. */
export function surrounded(p: Point, points: Point[]): boolean {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const q of list) {
      while (out.length > 1 && turn(out.at(-2)!, out.at(-1)!, q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  const outline = [...half(sorted), ...half(sorted.reverse())];
  return outline.length > 2 && outline.every((a, i) => turn(a, outline[(i + 1) % outline.length]!, p) >= 0);
}

const areaOf = (h: Sighting) => `${h.country}/${h.region}`;

/**
 * For one chain's known hotels, a function that says whether a run covered a hotel it doesn't list:
 * it has either the hotel's whole state, or most of the nearest hotels, on every side of it. Hotels
 * that opened after the run count as not listed, which can only keep a hotel, never drop one.
 */
export function coverage(known: Sighting[]): (hotel: Sighting, run: Run) => boolean {
  const areas = new Map<string, Sighting[]>();
  for (const h of known) areas.set(areaOf(h), [...(areas.get(areaOf(h)) ?? []), h]);
  const around = new Map<string, Placed[]>();
  const listed = new Map<Run, { ids: Set<string>; whole: Set<string> }>();

  const nearest = (hotel: Placed) => {
    let near = around.get(hotel.id);
    if (!near) {
      near = (areas.get(areaOf(hotel)) ?? [])
        .filter((o): o is Placed => o.id !== hotel.id && o.lat !== null && o.lon !== null)
        .map((o) => ({ o, d: metres(hotel, o) }))
        .filter(({ d }) => d <= NEAR)
        .sort((a, b) => a.d - b.d)
        .slice(0, NEAREST)
        .map(({ o }) => o);
      around.set(hotel.id, near);
    }
    return near;
  };

  const read = (run: Run) => {
    let found = listed.get(run);
    if (!found) {
      const ids = new Set(run.hotels.map((h) => h.id));
      const whole = new Set<string>();
      for (const [area, all] of areas) {
        const [country, state] = area.split("/");
        const got = all.filter((h) => ids.has(h.id)).length;
        if (BY_STATE.has(country!) && state && all.length >= SMALLEST_STATE && all.length < PAGE && got >= STATE_SHARE * all.length) whole.add(area);
      }
      listed.set(run, (found = { ids, whole }));
    }
    return found;
  };

  return (hotel, run) => {
    const { ids, whole } = read(run);
    if (whole.has(areaOf(hotel))) return true;
    if (hotel.lat === null || hotel.lon === null) return false;
    const near = nearest(hotel as Placed);
    const got = near.filter((o) => ids.has(o.id));
    return near.length >= FEWEST && got.length >= NEARBY_SHARE * near.length && surrounded([hotel.lon, hotel.lat], got.map((o) => [o.lon, o.lat]));
  };
}
