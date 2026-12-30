// Puts the sources together: one station for each place, and each train once. Pure.
import { km } from "../../shared/geo.ts";
import { fold } from "../../shared/text.ts";
import { daysIn, later, spotKey, type SpotRow, type TrainsFile, type Use } from "../../shared/trains.ts";
import { ahead } from "./zones.ts";

export interface Place {
  /** Every name it has, with the source of each. */
  names: { feed: string; name: string }[];
  lat: number;
  lon: number;
  /** Everywhere the sources put it, the one above first. */
  spots: [lat: number, lon: number][];
  /** Minutes its clock is ahead of UTC. */
  ahead: number;
}

export interface Call {
  /** Index in `places`. */
  at: number;
  /** Minutes after midnight UTC on the day it starts. Below 0 is the evening before. */
  arrives: number;
  leaves: number;
  use: Use;
}

export interface Service {
  feed: string;
  /** Every source it was put together from, for a train joined at a border. */
  parts?: string[];
  /** The country of its source. */
  country: string;
  railway: string;
  kind: string;
  number: string;
  days: number;
  calls: Call[];
}

export interface Merged {
  places: Place[];
  trains: Service[];
  /** Trains a week dropped because another source has them, and joined at a border. */
  repeats: number;
  joined: number;
}

/** A name without the words that only some sources add. */
const plain = (name: string) => fold(name.replace(/\([A-Z]{2}\)/, "")).replace(/\b(?:hbf|hauptbahnhof|bahnhof|bf|gare|station|stasjon|estacion|railway|train|amtrak|centraal|central|centrale|hl n|hlavni nadrazi|gl|hall|de|la|le|du|di|the|at)\b|\d+| /g, "");

interface Spot { feed: string; name: string; plain: string; lat: number; lon: number; ahead: number; clock: Set<number> }

/** Closer than this is one station even when one source has two names for it. */
const TOUCHING = 0.15;
/** Closer than this is one station, unless one source lists both. */
const NEAR = 0.3;
/** Closer than this is one station when the names or the trains agree. */
const AROUND = 1.6;

function joinStations(spots: Spot[]): number[] {
  const parent = spots.map((_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!; return i; };
  const members = new Map(spots.map((_, i) => [i, [i]]));
  /** One source knows its own stations, so two of its names are two places. */
  const clash = (a: number, b: number) => members.get(a)!.some((i) => members.get(b)!.some((j) => spots[i]!.feed === spots[j]!.feed && spots[i]!.plain !== spots[j]!.plain && km(spots[i]!, spots[j]!) > TOUCHING));
  const join = (i: number, j: number) => {
    const [a, b] = [root(i), root(j)];
    if (a === b || clash(a, b)) return;
    parent[b] = a;
    members.set(a, [...members.get(a)!, ...members.get(b)!]);
    members.delete(b);
  };

  const grid = new Map<string, number[]>();
  const pairs: { i: number; j: number; rank: number }[] = [];
  spots.forEach((spot, i) => {
    const [y, x] = [Math.round(spot.lat / 0.02), Math.round(spot.lon / 0.03)];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const j of grid.get(`${y + dy},${x + dx}`) ?? []) {
      const other = spots[j]!;
      const far = km(spot, other);
      if (far > AROUND) continue;
      const named = !!spot.plain && spot.plain === other.plain;
      if (named) pairs.push({ i, j, rank: far - 10 });
      else if (spot.feed === other.feed) { if (far < TOUCHING) pairs.push({ i, j, rank: far }); }
      else {
        // Different names: go by the trains. The same minutes past midnight at both, again and again, is one station.
        const shared = [...spot.clock].filter((t) => other.clock.has(t)).length;
        if (shared >= 3 && shared >= 0.5 * Math.min(spot.clock.size, other.clock.size)) pairs.push({ i, j, rank: far - 5 });
        else if (far < NEAR) pairs.push({ i, j, rank: far });
      }
    }
    const key = `${y},${x}`;
    grid.set(key, [...(grid.get(key) ?? []), i]);
  });
  for (const { i, j } of pairs.sort((a, b) => a.rank - b.rank)) join(i, j);
  return spots.map((_, i) => root(i));
}

/** Minutes two sources can differ by for the same train. */
const SLACK = 2;
const DAY = 1440;
const wrap = (t: number) => ((t % DAY) + DAY) % DAY;
const near = (a: number, b: number) => { const d = wrap(a - b); return d <= SLACK || d >= DAY - SLACK; };
/** How many days after the start a time is. */
const dayOf = (t: number) => Math.floor(t / DAY);

/** Where the second half takes over, when both list the stretch across the border at the same times. */
function overlap(t: Service, u: Service): { cut: number; move: number } | undefined {
  const [start, end] = [u.calls[0]!, t.calls.at(-1)!];
  const cut = t.calls.findIndex((c, i) => i && i < t.calls.length - 1 && c.at === start.at && near(c.leaves, start.leaves));
  if (cut < 0 || t.feed === u.feed) return undefined;
  const move = Math.round((t.calls[cut]!.leaves - start.leaves) / DAY) * DAY;
  const there = u.calls.findIndex((c) => c.at === end.at && Math.abs(c.arrives + move - end.arrives) <= SLACK);
  const been = new Set(t.calls.slice(0, cut).map((c) => c.at));
  return there < 1 || there === u.calls.length - 1 || u.calls.some((c) => been.has(c.at)) ? undefined : { cut, move };
}

/**
 * One train that two sources time differently on the way: same first and last stations, at least three and
 * most of the shorter listing in common, and the same minute at one end.
 */
function sameEnds(t: Service, u: Service, by: number): boolean {
  const [a, b, y, z] = [t.calls[0]!, u.calls[0]!, t.calls.at(-1)!, u.calls.at(-1)!];
  if (a.at !== b.at || y.at !== z.at) return false;
  const close = (p: number, q: number) => Math.abs(p - q - by * DAY) <= SLACK;
  if (!close(a.leaves, b.leaves) && !close(y.arrives, z.arrives)) return false;
  const here = new Set(t.calls.map((c) => c.at));
  const both = u.calls.filter((c) => here.has(c.at)).length;
  return both >= 3 && both >= 0.6 * Math.min(t.calls.length, u.calls.length);
}

/** Takes out trains that a longer listing in another source already has. */
function dropRepeats(trains: Service[]): { trains: Service[]; repeats: number } {
  // Arrivals only match arrivals, and departures departures: one train can leave as another comes in.
  const calls = new Map<number, { train: number; time: number }[]>();
  const times = (t: Service, n: number): [number, 0 | 1][] => [...(n ? [[t.calls[n]!.arrives, 0] as [number, 0]] : []), ...(n < t.calls.length - 1 ? [[t.calls[n]!.leaves, 1] as [number, 1]] : [])];
  const keyOf = (at: number, time: number, way: 0 | 1) => (at * DAY + wrap(time)) * 2 + way;
  trains.forEach((t, i) => t.calls.forEach((c, n) => {
    for (const [time, way] of times(t, n)) {
      const key = keyOf(c.at, time, way);
      const list = calls.get(key);
      if (list) list.push({ train: i, time });
      else calls.set(key, [{ train: i, time }]);
    }
  }));
  const days = trains.map((t) => t.days);
  let repeats = 0;
  const order = trains.map((_, i) => i).sort((a, b) => trains[b]!.calls.length - trains[a]!.calls.length || a - b);
  const rank = new Map(order.map((i, n) => [i, n]));
  for (const i of order) {
    if (!days[i]) continue;
    const t = trains[i]!;
    /** Calls in common with each other train, by how many days later that one starts. */
    const common = new Map<string, number>();
    for (const [n, c] of t.calls.entries()) {
      const seen = new Set<string>();
      for (const [time, way] of times(t, n)) for (let d = -SLACK; d <= SLACK; d++) for (const o of calls.get(keyOf(c.at, time + d, way)) ?? []) {
        if (trains[o.train]!.feed === t.feed || rank.get(o.train)! < rank.get(i)!) continue;
        seen.add(`${o.train} ${dayOf(time + d) - dayOf(o.time)}`);
      }
      for (const key of seen) common.set(key, (common.get(key) ?? 0) + 1);
    }
    for (const [key, n] of common) {
      const [o, by] = key.split(" ").map(Number) as [number, number];
      const other = trains[o]!;
      // Two railways of one country can have trains that leave together, as Italy's do.
      if (t.country === other.country && t.railway !== other.railway) continue;
      if (!(n >= 2 && n >= 0.6 * (other.calls.length - 1)) && !sameEnds(t, other, by)) continue;
      if (overlap(t, other) || overlap(other, t)) continue;
      const both = days[o]! & later(days[i]!, by);
      repeats += daysIn(both);
      days[o]! &= ~both;
    }
  }
  return { trains: trains.flatMap((t, i) => (days[i] ? [{ ...t, days: days[i]! }] : [])), repeats };
}

/** How long a train can wait at a border and still be the same train. */
const WAIT = 45;
/** The same, for trains without a number. */
const SHORT_WAIT = 30;

/**
 * Stations where one railway hands a train to the next, and the files cut it in two. Germany's file has
 * no train numbers, so there two halves of the same kind count as one train. Anywhere else, that could be
 * two trains that happen to meet. By how their names start, folded.
 */
const BORDERS = /^(?:salzburg h|passau h|kufstein|brenner|hegyeshalom|mosonmagyarovar|padborg|basel sbb|schaffhausen|singen|decin h|bad schandau|rzepin|strasbourg|kehl|saarbrucken h|forbach|buchs sg|st margrethen|lindau|bregenz|feldkirch|breclav|furth im wald|domazlice|horka|gorlitz|zgorzelec|bad bentheim|emmerich|aachen h|venlo|tarvisio|villach h|jesenice|dobova|spielfeld|frankfurt oder)/;

/** Kinds that change their name at a border. */
const sort = (kind: string) => (kind === "ECE" ? "EC" : kind);

/** Joins a train that is cut at a border to its other half. */
function joinHalves(trains: Service[], places: Place[]): { trains: Service[]; joined: number } {
  const border = places.map((p) => p.names.some(({ name }) => BORDERS.test(fold(name))));
  const starts = new Map<number, number[]>();
  trains.forEach((t, i) => starts.set(t.calls[0]!.at, [...(starts.get(t.calls[0]!.at) ?? []), i]));
  /** Minutes between two halves, or undefined when they can't be the same train. */
  const wait = (t: Service, u: Service): number | undefined => {
    const [end, start] = [t.calls.at(-1)!, u.calls[0]!];
    const minutes = wrap(start.leaves - end.arrives);
    if (t === u || minutes > WAIT) return undefined;
    // Great Britain uses its numbers more than once a day.
    const named = !!t.number && t.number === u.number && !(t.feed === "gb" && u.feed === "gb");
    if (!named && ((t.number && u.number) || !border[end.at] || sort(t.kind) !== sort(u.kind) || (t.feed === u.feed && t.railway === u.railway) || minutes > SHORT_WAIT)) return undefined;
    const been = new Set(t.calls.slice(0, -1).map((c) => c.at));
    return u.calls.slice(1).some((c) => been.has(c.at)) ? undefined : minutes;
  };
  /** `drop` is how many of the first half's last calls the second has too, and `move` how much later its clock runs. */
  const pairs: { i: number; j: number; drop: number; minutes: number; move: number }[] = [];
  trains.forEach((t, i) => {
    const end = t.calls.at(-1)!;
    t.calls.forEach((c, n) => {
      for (const j of n ? starts.get(c.at) ?? [] : []) {
        const u = trains[j]!;
        const both = overlap(t, u);
        if (both?.cut === n) pairs.push({ i, j, drop: t.calls.length - 1 - n, minutes: -1, move: both.move });
        else if (n === t.calls.length - 1) {
          const minutes = wait(t, u);
          if (minutes !== undefined) pairs.push({ i, j, drop: 0, minutes, move: end.arrives + minutes - u.calls[0]!.leaves });
        }
      }
    });
  });
  let joined = 0;
  // The surest first, then the shortest wait, and each half used once a day.
  const after = new Map<number, { j: number; drop: number; move: number; days: number }[]>();
  const [out, into] = [trains.map((t) => t.days), trains.map((t) => t.days)];
  for (const { i, j, drop, minutes, move } of pairs.sort((a, b) => a.minutes - b.minutes || a.i - b.i || a.j - b.j)) {
    const by = Math.round(move / DAY);
    const both = out[i]! & later(into[j]!, -by);
    if (!both) continue;
    out[i]! &= ~both;
    into[j]! &= ~later(both, by);
    joined += daysIn(both);
    after.set(i, [...(after.get(i) ?? []), { j, drop, move, days: both }]);
  }
  // A train can be cut more than once, so follow each from a half that nothing leads into.
  const whole: Service[] = [];
  /** The railway with the longest part gives the train its name, so that it has the same one both ways. */
  const spent = (t: Service) => t.calls.at(-1)!.arrives - t.calls[0]!.leaves;
  const follow = (made: Service & { main: { railway: string; kind: string; spent: number } }, i: number, offset: number) => {
    let left = made.days;
    for (const { j, drop, move, days } of after.get(i) ?? []) {
      const both = left & later(days, offset);
      if (!both) continue;
      left &= ~both;
      const u = trains[j]!;
      const main = spent(u) > made.main.spent ? { railway: u.railway, kind: u.kind, spent: spent(u) } : made.main;
      const calls = u.calls.map((c) => ({ ...c, arrives: c.arrives + move + offset * DAY, leaves: c.leaves + move + offset * DAY }));
      const at = made.calls[made.calls.length - 1 - drop]!;
      const total = offset + Math.round(move / DAY);
      follow({ ...made, main, parts: [...new Set([...(made.parts ?? [made.feed]), u.feed])], days: both, number: made.number || u.number, calls: [...made.calls.slice(0, made.calls.length - 1 - drop), { ...at, leaves: calls[0]!.leaves, use: 0 }, ...calls.slice(1)] }, j, total);
    }
    if (left) { const { main: { railway, kind }, ...train } = made; whole.push({ ...train, railway, kind, days: left }); }
  };
  trains.forEach((t, i) => { if (into[i]) follow({ ...t, main: { railway: t.railway, kind: t.kind, spent: spent(t) }, days: into[i]! }, i, 0); });
  return { trains: whole, joined };
}

/** All the trains of some sources, given as id and file. */
export function merge(files: Map<string, TrainsFile>): Merged {
  // One day for every clock, or a file from before the clocks changed would be an hour off the others.
  const day = [...files.values()].map((f) => f.week).sort().at(-1) ?? "";
  const clock = new Map([...new Set([...files.values()].map((f) => f.zone))].map((zone) => [zone, ahead(zone, day)]));
  const spots: Spot[] = [];
  const first = new Map<string, number>();
  for (const [feed, file] of files) {
    first.set(feed, spots.length);
    for (const [name, lat, lon, shift] of file.stations) spots.push({ feed, name, plain: plain(name), lat, lon, ahead: clock.get(file.zone)! + shift, clock: new Set() });
  }
  const trains: Service[] = [];
  for (const [feed, file] of files) {
    const base = first.get(feed)!;
    for (const [railway, kind, stops, times, runs, use] of file.trains) for (const [leaves, days, number] of runs) {
      const start = leaves - clock.get(file.zone)!;
      const calls = stops.map((s, i): Call => ({ at: base + s, arrives: start + times[2 * i]!, leaves: start + times[2 * i + 1]!, use: Number(use?.[i] ?? 0) as Use }));
      for (const c of calls) spots[c.at]!.clock.add(wrap(c.leaves));
      trains.push({ feed, country: file.country, railway, kind, number, days, calls });
    }
  }
  const root = joinStations(spots);
  const ids = [...new Set(root)];
  const index = new Map(ids.map((r, i) => [r, i]));
  const places = ids.map((r): Place => ({ names: [], spots: [[spots[r]!.lat, spots[r]!.lon]], lat: spots[r]!.lat, lon: spots[r]!.lon, ahead: spots[r]!.ahead }));
  spots.forEach(({ feed, name, lat, lon }, i) => {
    const place = places[index.get(root[i]!)!]!;
    place.names.push({ feed, name });
    if (!place.spots.some(([a, b]) => a === lat && b === lon)) place.spots.push([lat, lon]);
  });
  for (const t of trains) t.calls = t.calls.map((c) => ({ ...c, at: index.get(root[c.at]!)! })).filter((c, i, all) => !i || c.at !== all[i - 1]!.at);
  const { trains: once, repeats } = dropRepeats(trains.filter((t) => t.calls.length > 1));
  const { trains: whole, joined } = joinHalves(once, places);
  // A joined train can be one that some source has whole.
  const last = dropRepeats(whole);
  return { places, trains: last.trains, repeats: repeats + last.repeats, joined };
}

/** The town of a station, when its sources put it in slightly different places: the one most of them are in. */
export function spotOf(place: Place, spots: Map<string, SpotRow>): SpotRow | undefined {
  const all = place.spots.flatMap(([lat, lon]) => { const spot = spots.get(spotKey(lat, lon)); return spot ? [spot] : []; });
  const votes = (s: SpotRow) => all.filter((o) => o[2] === s[2]).length;
  return all.sort((a, b) => votes(b) - votes(a))[0];
}

/** Trains a week from one set of places to another, by railway, and the fastest in minutes. Trains coupled together count once. */
export function between({ trains }: Merged, from: Set<number>, to: Set<number>): Map<string, { week: number; fastest: number }> {
  const out = new Map<string, { week: number; fastest: number }>();
  const seen = new Map<string, number>();
  for (const t of trains) {
    const i = t.calls.findLastIndex((c) => from.has(c.at) && c.use !== 2);
    const j = t.calls.findIndex((c, n) => n > i && to.has(c.at) && c.use !== 1);
    if (i < 0 || j < 0) continue;
    const [on, off] = [t.calls[i]!, t.calls[j]!];
    // Two halves can have set out on different days, so both go by the day they leave here.
    const by = Math.floor(on.leaves / 1440);
    const days = later(t.days, by);
    const key = `${t.railway} ${on.at} ${on.leaves - by * 1440} ${off.at} ${off.arrives - by * 1440}`;
    const fresh = days & ~(seen.get(key) ?? 0);
    seen.set(key, (seen.get(key) ?? 0) | days);
    const row = out.get(t.railway) ?? { week: 0, fastest: Infinity };
    row.week += daysIn(fresh);
    row.fastest = Math.min(row.fastest, off.arrives - on.leaves);
    out.set(t.railway, row);
  }
  return out;
}
