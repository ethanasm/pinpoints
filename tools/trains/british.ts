// Reads the long-distance trains of one week out of Network Rail's schedule for Great Britain.
//
// The file is one JSON record a line. A train's timetable for part of the year (P) can be changed for
// some days (O), added to (N) or cancelled (C), and the letter first in the alphabet wins.
import { createReadStream, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { pipeline } from "node:stream";
import { createGunzip } from "node:zlib";
import { km } from "../../shared/geo.ts";
import type { Station, Stop, Timetable, Train } from "./gtfs.ts";
import { addDays } from "./weeks.ts";

/** The operators here, by Network Rail's codes. `all` are the ones that only run long-distance trains. */
const OPERATORS: Record<string, { name: string; all?: true }> = {
  VT: { name: "Avanti West Coast", all: true },
  GR: { name: "LNER", all: true },
  XC: { name: "CrossCountry", all: true },
  TP: { name: "TransPennine Express", all: true },
  HT: { name: "Hull Trains", all: true },
  GC: { name: "Grand Central", all: true },
  LD: { name: "Lumo", all: true },
  LF: { name: "Lumo", all: true },
  CS: { name: "Caledonian Sleeper", all: true },
  GW: { name: "GWR" },
  EM: { name: "East Midlands Railway" },
  SW: { name: "South Western Railway" },
  SR: { name: "ScotRail" },
  AW: { name: "Transport for Wales" },
  LE: { name: "Greater Anglia" },
  LM: { name: "West Midlands Trains" },
  CH: { name: "Chiltern Railways" },
  GN: { name: "Great Northern" },
  SE: { name: "Southeastern" },
  NT: { name: "Northern" },
};
/** The others' trains count from this far, with this much between stops, which leaves out slow commuter trains. */
const FAR = 100;
const APART = 10.5;

interface Location {
  tiploc_code: string;
  public_arrival?: string | null;
  public_departure?: string | null;
}
export interface Schedule {
  CIF_train_uid: string;
  CIF_stp_indicator: "C" | "N" | "O" | "P";
  schedule_days_runs: string;
  schedule_start_date: string;
  schedule_end_date: string;
  atoc_code?: string | null;
  train_status?: string | null;
  schedule_segment?: { signalling_id?: string | null; CIF_train_category?: string | null; CIF_sleepers?: string | null; schedule_location?: Location[] };
}

/** The days of a week that a schedule covers, Monday is 1. */
export function daysOf(s: Pick<Schedule, "schedule_days_runs" | "schedule_start_date" | "schedule_end_date">, monday: string): number {
  let days = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDays(monday, i);
    if (s.schedule_days_runs[i] === "1" && day >= s.schedule_start_date.slice(0, 10) && day <= s.schedule_end_date.slice(0, 10)) days |= 1 << i;
  }
  return days;
}

/** What runs in a week once the changes are laid over the permanent timetable. */
export function overlay(schedules: Schedule[], monday: string): { schedule: Schedule; days: number }[] {
  const taken = new Map<string, number>();
  const out: { schedule: Schedule; days: number }[] = [];
  for (const schedule of [...schedules].sort((a, b) => (a.CIF_stp_indicator < b.CIF_stp_indicator ? -1 : a.CIF_stp_indicator > b.CIF_stp_indicator ? 1 : 0))) {
    const before = taken.get(schedule.CIF_train_uid) ?? 0;
    const days = daysOf(schedule, monday) & ~before;
    if (!days) continue;
    taken.set(schedule.CIF_train_uid, before | days);
    if (schedule.CIF_stp_indicator !== "C") out.push({ schedule, days });
  }
  return out;
}

/** "0915" or "0915H", in minutes. */
const minutes = (time: string | null | undefined) => (time && /^\d{4}/.test(time) ? Number(time.slice(0, 2)) * 60 + Number(time.slice(2, 4)) : undefined);

export function toTrain(schedule: Schedule, days: number, stations: Map<string, Station>, lost: Set<string>): Train | undefined {
  const operator = OPERATORS[schedule.atoc_code ?? ""];
  const { schedule_location: calls = [], CIF_train_category: category = "", signalling_id: id } = schedule.schedule_segment ?? {};
  // Buses and ships are in the file too.
  if (!operator || /^[BS]/.test(category ?? "") || /^[BS45]$/.test(schedule.train_status ?? "")) return undefined;
  const stops: Stop[] = [];
  let far = 0;
  let clock = 0;
  for (const call of calls) {
    const [arrival, departure] = [minutes(call.public_arrival), minutes(call.public_departure)];
    if (arrival === undefined && departure === undefined) continue;
    if (!stations.has(call.tiploc_code)) { lost.add(call.tiploc_code); continue; }
    // Times start again at midnight.
    const next = (time: number) => { while (time < clock - 720) time += 1440; clock = time; return time; };
    const arrives = next(arrival ?? departure!);
    const leaves = next(departure ?? arrival!);
    const before = stops.at(-1);
    if (before) far += km(stations.get(before.station)!, stations.get(call.tiploc_code)!);
    stops.push({ station: call.tiploc_code, arrives, leaves, use: arrival === undefined && before ? 1 : departure === undefined ? 2 : 0 });
  }
  if (stops.length < 2 || (!operator.all && (far < FAR || far / (stops.length - 1) < APART))) return undefined;
  const last = stops.at(-1)!;
  last.use = stops[0]!.use = 0;
  return { railway: operator.name, kind: schedule.atoc_code === "CS" || schedule.schedule_segment?.CIF_sleepers ? "Sleeper" : operator.name, number: id ?? "", days, stops };
}

/** Station positions by Network Rail's code, from the list of public transport stops, NaPTAN. */
export function stationsFrom(csv: string): Map<string, Station> {
  const [head, ...lines] = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean).map((line) => (line.match(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g) ?? []).map((cell) => cell.replace(/,$/, "").replace(/^"|"$/g, "").replaceAll('""', '"')));
  const at = (name: string) => head!.indexOf(name);
  const [code, name, lon, lat] = [at("ATCOCode"), at("CommonName"), at("Longitude"), at("Latitude")];
  if ([code, name, lon, lat].some((i) => i < 0)) throw new Error("NaPTAN's columns have changed");
  return new Map(lines.filter((l) => l[code]?.startsWith("9100") && Number(l[lat])).map((l) => [l[code]!.slice(4), { name: l[name]!.replace(/ (?:Rail|Railway)(?: Station)?$/i, ""), lat: Number(l[lat]), lon: Number(l[lon]) }]));
}

export async function readBritish(gz: string, naptan: string, mondays: string[]): Promise<{ week: string; until: string; timetable: Timetable; lost: string[] }> {
  const stations = stationsFrom(naptan);
  const wanted: Schedule[] = [];
  const last = addDays(mondays.toSorted().at(-1)!, 6);
  const first = mondays.toSorted()[0]!;
  const cancelled: Schedule[] = [];
  let until = "";
  let made: string | undefined;
  if (!existsSync(gz)) throw new Error("its timetable wasn't downloaded");
  // A broken file ends the reading early, so the reason is kept and thrown after it.
  let broken: Error | null | undefined;
  const text = pipeline(createReadStream(gz), createGunzip(), (error) => { broken = error; });
  for await (const line of createInterface({ input: text, crlfDelay: Infinity })) {
    if (line.startsWith('{"JsonTimetableV1"')) {
      const stamp = Number(JSON.parse(line).JsonTimetableV1.timestamp);
      if (stamp) made = new Date(stamp * 1000).toISOString().slice(0, 10);
    }
    if (!line.startsWith('{"JsonScheduleV1"')) continue;
    const s = JSON.parse(line).JsonScheduleV1 as Schedule;
    if (s.schedule_end_date > until) until = s.schedule_end_date;
    if (s.schedule_start_date > last || s.schedule_end_date < first) continue;
    if (s.CIF_stp_indicator === "C") cancelled.push(s);
    else if (OPERATORS[s.atoc_code ?? ""]) wanted.push(s);
    // A change can hand a train to an operator that isn't here, so it still counts as a change.
    else if (s.CIF_stp_indicator === "O") cancelled.push({ ...s, CIF_stp_indicator: "O" });
  }
  if (broken) throw broken;
  if (!wanted.length) throw new Error("No schedules in Network Rail's file");
  const uids = new Set(wanted.map((s) => s.CIF_train_uid));
  const all = [...wanted, ...cancelled.filter((s) => uids.has(s.CIF_train_uid))];
  const week = mondays.find((monday) => addDays(monday, 6) <= until) ?? mondays[0]!;
  const lost = new Set<string>();
  const trains = overlay(all, week).flatMap(({ schedule, days }) => toTrain(schedule, days, stations, lost) ?? []);
  return { week, until, timetable: { zone: "Europe/London", ...(made && { made }), stations, trains }, lost: [...lost] };
}
