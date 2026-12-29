// Merging runs into one list. Pure functions: no network, no clock.
import type { ChainId } from "../../shared/chains.ts";
import type { Hotel } from "../../shared/data.ts";
import type { Run, Sighting } from "./atp.ts";
import { coverage } from "./covered.ts";

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** A run with at least this share of the biggest run's hotels counts as complete. */
const COMPLETE = 0.9;
/** Missing from this many complete runs after it was last seen, or covering ones, means the hotel has gone. */
const MISSES = 3;
/** After this long unseen, two are enough. */
const OLD_DAYS = 400;
/** Covering runs must span this long, so that a hotel hidden for a week or two isn't dropped. */
const COVERED_DAYS = 28;

/**
 * One list per chain from the committed list and the runs just read. The newest sighting of a hotel
 * wins, and its date becomes the last-confirmed date. With `byPlace`, for a scraper that asks place by
 * place, a run counts against a hotel when it covered the hotel's surroundings, whatever its size:
 * a small run can have all of one state, and a big one can lack a whole city.
 */
export function mergeRuns(previous: Sighting[], runs: Run[], today: string, byPlace = false): Sighting[] {
  const latest = new Map(previous.map((h) => [h.id, h]));
  for (const run of [...runs].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const hotel of run.hotels) {
      const old = latest.get(hotel.id);
      if (old && old.seen > hotel.seen) continue;
      // A newer sighting can lack a position or address that an older one had, or that was filled in.
      const known = old && hotel.lat === null ? { lat: old.lat, lon: old.lon, street: hotel.street || old.street, city: hotel.city || old.city, region: hotel.region || old.region, country: hotel.country || old.country } : {};
      latest.set(hotel.id, { ...hotel, ...known });
    }
  }
  const biggest = Math.max(0, ...runs.map((r) => r.hotels.length));
  const least = Math.max(COMPLETE * biggest, COMPLETE * COMPLETE * previous.length);
  const complete = runs.filter((r) => r.hotels.length >= least).map((r) => r.date);
  const covered = byPlace && coverage([...latest.values()]);
  // Age alone never drops a hotel. Hilton can go a year without a complete run, and the
  // thousands last seen in the same old run would otherwise all go in one week.
  const gone = (h: Sighting) => {
    if (covered) {
      const missed = runs.filter((run) => run.date > h.seen && covered(h, run)).map((run) => run.date).sort();
      return missed.length >= MISSES && daysBetween(missed[0]!, missed.at(-1)!) >= COVERED_DAYS;
    }
    return complete.filter((date) => date > h.seen).length >= (daysBetween(h.seen, today) > OLD_DAYS ? 2 : MISSES);
  };
  return [...latest.values()]
    .filter((h) => !gone(h))
    .sort(byId);
}

export const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Metres between two points. */
export function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const s = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(s)));
}

const words = (name: string) => new Set(name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]+/gu) ?? []);

/** Same words in the name, whatever the order. */
export function sameName(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  return x.size === y.size && [...x].every((w) => y.has(w));
}

/**
 * Two records of one hotel under different codes, which happens when a chain re-lists a hotel. They
 * must share a chain, a name and a spot; two brands in one building stay two hotels. The more
 * recently seen one is kept.
 */
export function dedupe(hotels: Hotel[]): Hotel[] {
  const cells = new Map<string, Hotel[]>();
  const kept: Hotel[] = [];
  const order = [...hotels].sort((a, b) => b.seen.localeCompare(a.seen) || byId(a, b));
  for (const h of order) {
    const [y, x] = [Math.floor(h.lat * 100), Math.floor(h.lon * 100)];
    let twin = false;
    for (let dy = -1; dy <= 1 && !twin; dy++)
      for (let dx = -1; dx <= 1 && !twin; dx++)
        twin = (cells.get(`${h.chain}/${y + dy}/${x + dx}`) ?? []).some((o) => sameName(o.name, h.name) && metres(o, h) < 500);
    if (twin) continue;
    const key = `${h.chain}/${y}/${x}`;
    cells.set(key, [...(cells.get(key) ?? []), h]);
    kept.push(h);
  }
  return kept.sort(byId);
}

export function countByChain(hotels: { chain: ChainId }[]): Partial<Record<ChainId, number>> {
  const counts: Partial<Record<ChainId, number>> = {};
  for (const h of hotels) counts[h.chain] = (counts[h.chain] ?? 0) + 1;
  return counts;
}

/** The chains whose count fell by more than `limit`. Any entry here stops the refresh. */
export function drops(before: Partial<Record<ChainId, number>>, after: Partial<Record<ChainId, number>>, limit = 0.1): string[] {
  return (Object.entries(before) as [ChainId, number][])
    .filter(([chain, n]) => (after[chain] ?? 0) < n * (1 - limit))
    .map(([chain, n]) => `${chain}: ${n} to ${after[chain] ?? 0}`);
}
