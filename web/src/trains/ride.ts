// A trip along the railway: where a train is at any minute of it, and what is behind it. Pure.
import type { Tracks } from "../side/tracks.ts";
import type { Station, Trip } from "./net.ts";
import { clock } from "./words.ts";

type Point = [lon: number, lat: number];

/** The way from one stop to the next, and how far along it each of its points is. */
interface Leg { points: Point[]; far: number[] }
export interface Ride {
  stops: Station[];
  /** Minutes after the train sets out. */
  arrives: number[];
  leaves: number[];
  legs: Leg[];
  /** From the first stop to the last. */
  minutes: number;
  /** When it sets out, in minutes after midnight UTC. */
  start: number;
}
/** The last stop reached, and how much of the way to the next is done, from 0 to 1. */
export interface Spot { stop: number; part: number; point: Point }

function legOf(points: Point[]): Leg {
  const far = [0];
  for (let i = 1; i < points.length; i++) {
    const [[a, b], [x, y]] = [points[i - 1]!, points[i]!];
    far.push(far[i - 1]! + Math.hypot((x - a) * Math.cos((((b + y) / 2) * Math.PI) / 180), y - b));
  }
  return { points, far };
}

/** Without `tracks` it goes straight from stop to stop. */
export function rideOf({ line, i, j, leaves }: Trip, tracks?: Tracks): Ride {
  const stops = line.stops.slice(i, j + 1);
  const from = line.leaves[i]!;
  const arrives = line.arrives.slice(i, j + 1).map((m, n) => (n ? m - from : 0));
  return {
    stops, arrives, leaves: line.leaves.slice(i, j + 1).map((m) => m - from), minutes: arrives.at(-1)!, start: leaves,
    legs: stops.slice(1).map((b, n) => legOf(tracks ? tracks.path(stops[n]!, b) : [[stops[n]!.lon, stops[n]!.lat], [b.lon, b.lat]])),
  };
}

export function spotAt({ stops, arrives, leaves, legs, minutes }: Ride, t: number): Spot {
  if (t >= minutes) { const end = stops.at(-1)!; return { stop: stops.length - 1, part: 0, point: legs.at(-1)?.points.at(-1) ?? [end.lon, end.lat] }; }
  let stop = 0;
  while (stop < legs.length - 1 && arrives[stop + 1]! <= t) stop++;
  const part = Math.max(0, Math.min(1, (t - leaves[stop]!) / Math.max(1, arrives[stop + 1]! - leaves[stop]!)));
  return { stop, part, point: cut(legs[stop]!, part).at(-1)! };
}

/** The first part of the way between two stops. */
function cut({ points, far }: Leg, part: number): Point[] {
  const to = far.at(-1)! * part;
  let n = 1;
  while (n < points.length - 1 && far[n]! < to) n++;
  const [a, b] = [points[n - 1]!, points[n]!];
  const step = far[n]! - far[n - 1]!;
  const share = step ? Math.min(1, (to - far[n - 1]!) / step) : 0;
  return [...points.slice(0, n), [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]];
}

/** The track the train has been over. */
export function ridden(ride: Ride, { stop, part }: Spot): Point[][] {
  const done = ride.legs.slice(0, stop).map((l) => l.points);
  return part > 0 ? [...done, cut(ride.legs[stop]!, part)] : done;
}

/** Seconds to play a whole trip in: longer with more stops, so that each can be read as it goes by. */
export const playFor = ({ stops }: Ride) => Math.max(24, Math.min(75, stops.length * 1.8));

/** "At Dunsmuir", "Salinas to San Jose", and the clock there. */
export function rideWords({ stops, minutes, start }: Ride, { stop, part }: Spot, t: number): { where: string; time: string } {
  const [here, next] = [stops[stop]!, stops[stop + 1]];
  // Where it stops twice in one town, those need their whole names.
  const name = (s: Station) => (stops.some((other) => other !== s && other.town === s.town) ? s.label : s.town.name);
  const where = t >= minutes ? `Arrived in ${name(here)}` : part > 0 && next ? `${name(here)} to ${name(next)}` : `At ${name(here)}`;
  return { where, time: clock(Math.floor(start + t), here.ahead) };
}
