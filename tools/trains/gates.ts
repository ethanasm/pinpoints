// Decides whether a source's new timetable is good enough to replace the last one. Pure.
import { daysIn, type TrainsFile } from "../../shared/trains.ts";
import { between, type Merged } from "./merge.ts";

/** A source, and a railway in it, can't lose more of its trains than this from one week to the next. */
const LOST = 0.15;
const LOST_RAILWAY = 0.4;
/** Or grow by more than this, which would mean trains counted twice. */
const GREW = 0.4;
/** A railway with fewer trains a week than this can change by any share. */
const FEW = 50;
/** On the quietest day at least this share of the busiest day's trains run, in every source with this many. */
const QUIET = 0.3;
const MANY = 200;

export interface Count {
  week: number;
  railways: Map<string, number>;
  /** Monday first. */
  days: number[];
}

export function count({ trains }: Pick<TrainsFile, "trains">): Count {
  const out: Count = { week: 0, railways: new Map(), days: [0, 0, 0, 0, 0, 0, 0] };
  for (const [railway, , , , runs] of trains) for (const [, days] of runs) {
    out.week += daysIn(days);
    out.railways.set(railway, (out.railways.get(railway) ?? 0) + daysIn(days));
    for (let d = 0; d < 7; d++) if (days & (1 << d)) out.days[d]!++;
  }
  return out;
}

const percent = (now: number, before: number) => `${Math.round((now / before) * 100)}% of last time's ${before}`;

/** Why a source's new file can't be used, if it can't. */
export function problems(now: TrainsFile, before?: TrainsFile): string[] {
  const a = count(now);
  const out: string[] = [];
  if (!a.week) return ["it has no trains"];
  const [least, most] = [Math.min(...a.days), Math.max(...a.days)];
  if (a.week >= MANY && least < QUIET * most) out.push(`its quietest day has ${least} trains and its busiest ${most}`);
  if (!before) return out;
  const b = count(before);
  if (a.week < (1 - LOST) * b.week || a.week > (1 + GREW) * b.week) out.push(`its ${a.week} trains are ${percent(a.week, b.week)}`);
  for (const [railway, was] of b.railways) {
    const is = a.railways.get(railway) ?? 0;
    if (was >= FEW && is < (1 - LOST_RAILWAY) * was) out.push(`${railway}'s ${is} trains are ${percent(is, was)}`);
  }
  return out;
}

/** A route whose trains are known, and the sources they come from. */
export interface Known {
  from: string;
  to: string;
  /** Trains a week, at least and at most, all railways together. */
  week: [number, number];
  /** The fastest one's minutes, at least and at most. */
  minutes: [number, number];
  feeds: string[];
}

/** The known routes that are missing, or have too many trains, too few, or impossible times. `town` is each place's town and country. */
export function wrongRoutes(merged: Merged, town: string[], known: Known[], have: Set<string>): { feeds: string[]; why: string }[] {
  const at = (name: string) => new Set(town.flatMap((t, i) => (t === name ? [i] : [])));
  return known.filter((k) => k.feeds.every((f) => have.has(f))).flatMap(({ from, to, week, minutes, feeds }) => {
    const rows = [...between(merged, at(from), at(to)).values()];
    const n = rows.reduce((a, r) => a + r.week, 0);
    const fastest = Math.min(...rows.map((r) => r.fastest));
    if (n >= week[0] && n <= week[1] && fastest >= minutes[0] && fastest <= minutes[1]) return [];
    return [{ feeds, why: n ? `${from} to ${to} has ${n} trains a week, the fastest ${fastest} minutes. Expected ${week.join(" to ")}, ${minutes.join(" to ")} minutes` : `${from} to ${to} has no trains` }];
  });
}
