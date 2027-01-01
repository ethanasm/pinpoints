// Cuts an aircraft's day of positions into flights: where and when each was first and last seen.
// Pure. The rules come from the test in the maintainer's notes: a flight ends on the ground, at a
// long gap that is too slow to be one flight, or where the tracker marked a new leg.
import { gunzipSync } from "node:zlib";

/** An airline's callsign: its three-letter code, then a flight number. */
export const CALLSIGN = /^[A-Z]{3}\d[0-9A-Z]{0,4}$/;
const HAS_CALLSIGN = /"flight":"[A-Z]{3}\d/;

export interface Leg {
  hex: string;
  reg: string;
  type: string;
  callsign: string;
  /** Seconds, degrees and feet where it was first seen, and whether that was on the ground. */
  t0: number; lat0: number; lon0: number; alt0: number; ground0: boolean;
  t1: number; lat1: number; lon1: number; alt1: number; ground1: boolean;
  top: number;
  /** When it was first and last seen in the air. On the ground it may not be heard for an hour, so `t0` and `t1` can be far from these. */
  up: number; down: number;
}

type Point = [time: number, lat: number, lon: number, alt: number | "ground" | null, speed: unknown, track: unknown, flags: number, rate: unknown, details: { flight?: string } | null, ...rest: unknown[]];
interface Trace {
  icao: string;
  r?: string;
  t?: string;
  dbFlags?: number;
  timestamp: number;
  trace: Point[];
}

const RAD = Math.PI / 180;
function distance(lat0: number, lon0: number, lat1: number, lon1: number): number {
  const x = (((lon1 - lon0 + 540) % 360) - 180) * RAD * Math.cos(((lat0 + lat1) / 2) * RAD);
  return 6371 * Math.hypot((lat1 - lat0) * RAD, x);
}
/** Too slow over the ground to have been one flight in the air. */
const slow = (lat0: number, lon0: number, lat1: number, lon1: number, seconds: number) => (distance(lat0, lon0, lat1, lon1) / seconds) * 3600 < 250;

/** A gap in seconds long enough to have landed and left in, and how soon after it a new number shows. */
const SILENCE = 1500;
const NEW_NUMBER = 1200;

interface Open {
  t0: number; lat0: number; lon0: number; alt0: number; ground0: boolean;
  t1: number; lat1: number; lon1: number; alt1: number; ground1: boolean;
  calls: Map<string, number>;
  top: number;
  up: number; down: number;
}

export function cut(trace: Point[]): Open[] {
  const out: Open[] = [];
  let open: Open | null = null;
  let call = "";
  let ground: Point | null = null;
  /** The flight as it was before its last long silence, and the first point after that. */
  let silence: { before: Open; after: Point; alt: number } | null = null;
  const close = (landed?: Point) => {
    if (open) {
      if (landed) [open.t1, open.lat1, open.lon1, open.alt1, open.ground1] = [landed[0], landed[1], landed[2], 0, true];
      const seconds = open.t1 - open.t0;
      if ((open.top >= 3000 && seconds >= 600) || (open.top >= 1000 && seconds >= 480)) out.push(open);
    }
    open = null;
    silence = null;
  };
  for (const point of trace) {
    const [t, lat, lon, alt] = point;
    const flight = point[8]?.flight?.trim();
    if (flight && flight !== call) {
      // A new flight number soon after a silence: it landed somewhere out of range and left again.
      if (open && silence && CALLSIGN.test(flight) && t - silence.after[0] < NEW_NUMBER) {
        const now: Open = open;
        const { before, after, alt: height }: { before: Open; after: Point; alt: number } = silence;
        if (!before.calls.has(flight) && [...before.calls.keys()].some((c) => CALLSIGN.test(c))) {
          open = before;
          close();
          open = { ...now, t0: after[0], up: after[0], lat0: after[1], lon0: after[2], alt0: height, ground0: false, calls: new Map(), top: Math.max(height, now.alt1) };
        }
      }
      call = flight;
    }
    if (alt === "ground") {
      const o: Open | null = open;
      const gap = o ? t - o.t1 : 0;
      // Heard again much later than flying there takes, or as another flight: it landed somewhere first.
      const elsewhere = o && ((gap > 3600 && gap > 3600 + (distance(o.lat1, o.lon1, lat, lon) / 500) * 3600) || (gap > 3600 && CALLSIGN.test(call) && o.calls.size > 0 && !o.calls.has(call)));
      close(elsewhere ? undefined : point);
      ground = point;
      continue;
    }
    if (alt === null) continue;
    if (open) {
      const o: Open = open;
      const gap = t - o.t1;
      if (point[6] & 2 || (gap > 900 && slow(o.lat1, o.lon1, lat, lon, gap)) || (gap > 1200 && o.alt1 < 10000 && alt < 10000) || (gap > 3600 && call && o.calls.size && !o.calls.has(call))) close();
      else if (gap > SILENCE) silence = { before: { ...o, calls: new Map(o.calls) }, after: point, alt };
    }
    if (!open) {
      const from = ground && t - ground[0] < 900 ? ground : null;
      open = { t0: from ? from[0] : t, lat0: from ? from[1] : lat, lon0: from ? from[2] : lon, alt0: from ? 0 : alt, ground0: !!from, t1: t, lat1: lat, lon1: lon, alt1: alt, ground1: false, calls: new Map(), top: alt, up: t, down: t };
      ground = null;
    }
    [open.t1, open.lat1, open.lon1, open.alt1, open.down] = [t, lat, lon, alt, t];
    if (alt > open.top) open.top = alt;
    if (call) open.calls.set(call, (open.calls.get(call) ?? 0) + 1);
  }
  close();
  return out;
}

/** An aircraft's flights that carry an airline's callsign or none at all. Military ones are left out. */
export function legsOf(file: Uint8Array): Leg[] {
  const raw = file[0] === 0x1f && file[1] === 0x8b ? gunzipSync(file) : Buffer.from(file.buffer, file.byteOffset, file.length);
  const json = raw.toString("latin1");
  if (!HAS_CALLSIGN.test(json)) return [];
  let plane: Trace;
  try {
    plane = JSON.parse(json) as Trace;
  } catch {
    return [];
  }
  if ((plane.dbFlags ?? 0) & 1) return [];
  return cut(plane.trace).flatMap((leg) => {
    const callsign = [...leg.calls].reduce((a, b) => (b[1] > a[1] ? b : a), ["", 0] as [string, number])[0];
    if (callsign && !CALLSIGN.test(callsign)) return [];
    const { calls: _, ...rest } = leg;
    return [{ hex: plane.icao, reg: plane.r ?? "", type: plane.t ?? "", callsign, ...rest, t0: Math.round(plane.timestamp + leg.t0), t1: Math.round(plane.timestamp + leg.t1), up: Math.round(plane.timestamp + leg.up), down: Math.round(plane.timestamp + leg.down) }];
  });
}

const flag = (b: boolean) => (b ? "1" : "0");
export const toLine = (l: Leg): string => [l.hex, l.reg.replaceAll(",", " "), l.type, l.callsign, l.t0, l.lat0, l.lon0, l.alt0, flag(l.ground0), l.t1, l.lat1, l.lon1, l.alt1, flag(l.ground1), l.top, l.up, l.down].join();
export function fromLine(line: string): Leg {
  const f = line.split(",");
  // A file from before flights were timed would quietly leave a whole week without times.
  if (f.length !== 17) throw new Error("This day was read by an older version. Delete its file and read it again with day.ts.");
  return { hex: f[0]!, reg: f[1]!, type: f[2]!, callsign: f[3]!, t0: +f[4]!, lat0: +f[5]!, lon0: +f[6]!, alt0: +f[7]!, ground0: f[8] === "1", t1: +f[9]!, lat1: +f[10]!, lon1: +f[11]!, alt1: +f[12]!, ground1: f[13] === "1", top: +f[14]!, up: +f[15]!, down: +f[16]! };
}
