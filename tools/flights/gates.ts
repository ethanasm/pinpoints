// Decides whether a new week of flights is good enough to publish. Pure.
import type { RouteRow, Week } from "../../shared/flights.ts";

/** A week with fewer of its days than this isn't shown as the latest. */
export const FEWEST_DAYS = 6;
/** Flights a day this far from the usual mean the source or this code is broken, not that airlines changed. */
const LOWEST = 0.8;
const HIGHEST = 1.25;

/** Any hour of a day with less of its usual traffic than this is a hole in the archive. The quietest real hour has 0.72. */
const HOLE = 0.6;

export const median = (list: number[]) => {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Whether a day was caught from start to end, going by how many aircraft were in the air each hour. */
export function wholeDay(day: string, flights: { t0: number; t1: number }[]): boolean {
  const start = Date.parse(day) / 1000;
  const inAir = Array.from({ length: 24 }, () => 0);
  for (const { t0, t1 } of flights) {
    const [first, last] = [t0, t1].map((t) => (t - start) / 3600 - 0.5) as [number, number];
    for (let hour = Math.max(0, Math.ceil(first)); hour <= Math.min(23, Math.floor(last)); hour++) inAir[hour]!++;
  }
  return Math.min(...inAir) > HOLE * median(inAir);
}

/** Why the newest week can't be published, if it can't. */
export function problems(weeks: Week[], unknown: Map<string, number>, allowed: number): string[] {
  const last = weeks.at(-1)!;
  const out: string[] = [];
  if (last.days < FEWEST_DAYS) out.push(`The archive has only ${last.days} days of the week from ${last.from}`);
  const before = weeks.slice(0, -1).filter((w) => w.days > 0).map((w) => w.flights / w.days);
  if (before.length && last.days) {
    const share = last.flights / last.days / median(before);
    if (share < LOWEST || share > HIGHEST) out.push(`Flights a day are ${Math.round(share * 100)}% of the usual`);
  }
  const many = [...unknown].filter(([, n]) => n > allowed).sort((a, b) => b[1] - a[1]);
  if (many.length) out.push(`Callsign codes in no list in data/airlines.json: ${many.map(([code, n]) => `${code} (${n} flights)`).join(", ")}`);
  return out;
}

/** Big airlines that shrank or grew a lot in a week. Worth a look, but strikes and collapses are real. */
export function changes(weeks: Week[], routes: RouteRow[]): string[] {
  const n = weeks.length;
  if (n < 2) return [];
  const totals = new Map<string, [before: number, now: number]>();
  for (const [, , airline, counts] of routes) {
    const total = totals.get(airline) ?? [0, 0];
    total[0] += counts[n - 2]!;
    total[1] += counts[n - 1]!;
    totals.set(airline, total);
  }
  const scale = (weeks[n - 2]!.days || 1) / (weeks[n - 1]!.days || 1);
  return [...totals].filter(([, [before, now]]) => Math.max(before, now) > 700 && Math.abs((now * scale) / (before || 1) - 1) > 0.3).map(([code, [before, now]]) => `${code} ${before} -> ${now}`);
}
