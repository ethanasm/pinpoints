// Turns a week of trains into the file kept in data/trains. Pure.
import type { Run, StationRow, TrainRow, TrainsFile } from "../../shared/trains.ts";
import { titleCase } from "../data/names.ts";
import type { Feed } from "./feeds.ts";
import type { Timetable } from "./gtfs.ts";
import { impossible } from "./repair.ts";
import { ahead, zoneOf } from "./zones.ts";

export interface Packed {
  file: TrainsFile;
  /** Trains left out because their times can't be right, with why. */
  dropped: string[];
}

/** A station's name, with one that shouts written like the rest. */
export function stationName(name: string): string {
  const text = name.replace(/\s+/g, " ").trim();
  return /\p{L}{4}/u.test(text) && text === text.toUpperCase() ? titleCase(text).replace(/\.\p{L}/gu, (c) => c.toUpperCase()).replace(/ Av$/, " AV").replace(/^Bwi\b/, "BWI") : text;
}

export function pack(feed: Feed, timetable: Timetable, week: string, read: string, countryAt: (lat: number, lon: number) => string | undefined): Packed {
  const t = feed.repair?.(timetable) ?? timetable;
  const dropped: string[] = [];
  const good = t.trains.filter((train) => {
    const why = impossible(train, t);
    if (why) dropped.push(`${train.kind} ${train.number}: ${why}`);
    return !why;
  });

  // In order of name and place, so that a refresh changes only the lines that changed.
  const used = [...new Set(good.flatMap((train) => train.stops.map((s) => s.station)))];
  const order = used.map((id) => ({ id, s: t.stations.get(id)! })).sort((a, b) => a.s.name.localeCompare(b.s.name, "en") || a.s.lat - b.s.lat || a.s.lon - b.s.lon || (a.id < b.id ? -1 : 1));
  const index = new Map(order.map(({ id }, i) => [id, i]));
  const stations = order.map(({ s }): StationRow => {
    const [lat, lon] = [Number(s.lat.toFixed(4)), Number(s.lon.toFixed(4))];
    return [stationName(s.name), lat, lon, ahead(s.zone ?? zoneOf(countryAt(lat, lon) ?? feed.country, lat, lon) ?? t.zone, week) - ahead(t.zone, week)];
  });

  const rows = new Map<string, TrainRow>();
  for (const train of good) {
    const start = train.stops[0]!.leaves;
    const stops = train.stops.map((s) => index.get(s.station)!);
    const times = train.stops.flatMap((s) => [s.arrives - start, s.leaves - start]);
    // Nobody waits at the first stop or stays on after the last.
    times[0] = 0;
    times[times.length - 1] = times.at(-2)!;
    const use = train.stops.map((s, i) => (i === 0 || i === train.stops.length - 1 ? 0 : s.use)).join("");
    const key = JSON.stringify([train.railway, train.kind, stops, times, use]);
    const row: TrainRow = rows.get(key) ?? [train.railway, train.kind, stops, times, [], ...(/[12]/.test(use) ? [use] : []) as [string?]];
    rows.set(key, row);
    row[4].push([start, train.days, train.number]);
  }
  for (const row of rows.values()) row[4] = tidy(row[4]);
  const trains = [...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => row);
  return {
    dropped,
    file: { source: feed.source, license: feed.license, country: feed.country, week, read, ...(feed.dated && t.made && { asOf: t.made }), zone: t.zone, stations, trains },
  };
}

/** The same train listed for different days, or twice, as one. */
function tidy(runs: Run[]): Run[] {
  const by = new Map<string, Run>();
  for (const [leaves, days, number] of runs) {
    const run = by.get(`${leaves} ${number}`);
    if (run) run[1] |= days;
    else by.set(`${leaves} ${number}`, [leaves, days, number]);
  }
  return [...by.values()].sort((a, b) => a[0] - b[0] || (a[2] < b[2] ? -1 : 1));
}
