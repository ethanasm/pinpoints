// Reads the long-distance trains of one week out of a GTFS feed.
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Use } from "../../shared/trains.ts";
import { latin, railwayName, type Feed, type Raw } from "./feeds.ts";

export interface Station {
  name: string;
  lat: number;
  lon: number;
  /** Its time zone, when the feed says. */
  zone?: string;
}

export interface Stop {
  station: string;
  arrives: number;
  leaves: number;
  use: Use;
}

export interface Train {
  railway: string;
  kind: string;
  number: string;
  /** Days of the week it runs, Monday is 1. */
  days: number;
  stops: Stop[];
}

export interface Timetable {
  /** The time zone the times are in. */
  zone: string;
  /** The day the source made the file, when it says. */
  made?: string;
  stations: Map<string, Station>;
  trains: Train[];
}

const TABLES = ["agency", "routes", "trips", "stops", "stop_times", "calendar", "calendar_dates", "feed_info", "translations"];
/** A column name as SQL. They come from downloaded files, so one could hold anything. */
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
const names = (zip: string) => execFileSync("unzip", ["-Z1", zip], { maxBuffer: 1 << 26 }).toString().split("\n");

async function extract(zip: string, entry: string, to: string): Promise<void> {
  const child = spawn("unzip", ["-p", zip, entry], { stdio: ["ignore", "pipe", "inherit"] });
  const ended = new Promise<number>((resolve, reject) => child.on("close", (code) => resolve(code ?? 1)).on("error", reject));
  await pipeline(child.stdout, createWriteStream(to));
  const code = await ended;
  if (code) throw new Error(`unzip gave ${code} for ${entry} in ${zip}`);
}

/** A feed opened in DuckDB, with the views the queries below need. */
export async function openFeed(zip: string, folder: string, inside?: string, tables = TABLES): Promise<DuckDBConnection> {
  mkdirSync(folder, { recursive: true });
  if (inside) {
    const inner = join(folder, "inner.zip");
    if (!existsSync(inner)) await extract(zip, inside, inner);
    zip = inner;
  }
  const entries = names(zip);
  for (const table of tables) {
    const path = join(folder, `${table}.txt`);
    const entry = entries.find((name) => name === `${table}.txt` || name.endsWith(`/${table}.txt`));
    if (entry && !existsSync(path)) await extract(zip, entry, path);
  }
  const db = await DuckDBInstance.create(":memory:");
  const c = await db.connect();
  await c.run(`set threads = 4; set memory_limit = '10GB'; set preserve_insertion_order = false; set temp_directory = '${join(folder, "tmp")}'; set enable_progress_bar = false;`);
  for (const table of tables) {
    const path = join(folder, `${table}.txt`);
    if (!existsSync(path) || statSync(path).size < 5) continue;
    const source = `read_csv('${path}', header = true, all_varchar = true, quote = '"', escape = '"', null_padding = true, strict_mode = false, parallel = ${table === "stop_times"})`;
    const columns = (await c.runAndReadAll(`describe select * from ${source}`)).getRowObjectsJson().map((r) => String(r["column_name"]));
    // Some feeds pad their columns or start with a byte order mark.
    const picked = columns.map((name) => `nullif(trim(${quoted(name)}), '') as ${quoted(name.replace(/^\uFEFF/, "").trim())}`);
    await c.run(`create ${table === "stop_times" ? "view" : "table"} ${table} as select ${picked.join(", ")} from ${source}`);
  }
  return c;
}

const rows = async <T>(c: DuckDBConnection, sql: string) => (await c.runAndReadAll(sql)).getRowObjectsJson() as T[];
const RAIL = "(try_cast(route_type as int) = 2 or try_cast(route_type as int) between 100 and 117)";

export interface Weeks {
  /** How many trains run in each week asked about. */
  count: Map<string, number>;
  /** The last day any train runs. */
  until: string;
}

/** Prepares the trips and their days, and says how many trains each of these weeks has. */
export async function weeksOf(c: DuckDBConnection, mondays: string[]): Promise<Weeks> {
  const has = new Set((await rows<{ t: string }>(c, "select table_name t from information_schema.tables")).map((r) => r.t));
  const cols = async (table: string) => new Set((await rows<{ c: string }>(c, `select column_name c from information_schema.columns where table_name = '${table}'`)).map((r) => r.c));
  const [route, trip, agency] = [await cols("routes"), await cols("trips"), await cols("agency")];
  const text = (table: Set<string>, prefix: string, name: string) => (table.has(name) ? `coalesce(${prefix}.${name}, '')` : "''");
  const from = [...mondays].sort()[0]!;
  await c.run(`create table rail as select t.trip_id, t.service_id, try_cast(r.route_type as int) type, ${text(route, "r", "route_short_name")} short, ${text(route, "r", "route_long_name")} long, ${text(trip, "t", "trip_short_name")} number,
      ${route.has("agency_id") && agency.has("agency_id") ? "coalesce((select any_value(a.agency_name) from agency a where a.agency_id = r.agency_id), (select any_value(agency_name) from agency))" : "(select any_value(agency_name) from agency)"} agency
    from trips t join routes r using (route_id) where ${RAIL}`);
  const day = (name: string) => `strptime(${name}, '%Y%m%d')::date`;
  const parts: string[] = [];
  if (has.has("calendar")) {
    const week = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].map((name, i) => `when ${i} then ${name}`).join(" ");
    parts.push(`select service_id, d::date d from (select *, unnest(generate_series(greatest(${day("start_date")}, date '${from}'), ${day("end_date")}, interval 1 day)) d from calendar) where case dayofweek(d) ${week} end = '1'`);
  }
  const dates = has.has("calendar_dates");
  if (dates) parts.push(`select service_id, ${day("date")} d from calendar_dates where exception_type = '1' and date >= '${from.replaceAll("-", "")}'`);
  if (!parts.length) throw new Error("No calendar in the feed");
  await c.run(`create table runs as select distinct service_id, d from (${parts.join(" union all ")}) x
    ${dates ? `where not exists (select 1 from calendar_dates g where g.service_id = x.service_id and g.exception_type = '2' and ${day("g.date")} = x.d)` : ""}`);
  const count = new Map<string, number>();
  for (const monday of mondays) count.set(monday, Number((await rows<{ n: string }>(c, `select count(*) n from rail join runs using (service_id) where d between date '${monday}' and date '${monday}' + 6`))[0]!.n));
  const until = (await rows<{ d: string | null }>(c, "select max(d)::varchar d from rail join runs using (service_id)"))[0]!.d ?? "";
  return { count, until };
}

/** Minutes after midnight. Past 1440 on the next day. */
const MINUTES = "create macro minutes(t) as try_cast(split_part(t, ':', 1) as int) * 60 + try_cast(split_part(t, ':', 2) as int)";
const KM = "create macro km(a, b, x, y) as 12742 * asin(sqrt(sin(radians(x - a) / 2) ^ 2 + cos(radians(a)) * cos(radians(x)) * sin(radians(y - b) / 2) ^ 2))";

export async function readWeek(c: DuckDBConnection, feed: Feed, monday: string): Promise<Timetable> {
  const cols = async (table: string) => new Set((await rows<{ c: string }>(c, `select column_name c from information_schema.columns where table_name = '${table}'`)).map((r) => r.c));
  const [stop, time] = [await cols("stops"), await cols("stop_times")];
  await c.run(MINUTES);
  await c.run(KM);
  await c.run(`create table week as select trip_id, any_value(agency) agency, any_value(type) type, any_value(short) short, any_value(long) long, any_value(number) number,
      sum(1 << (isodow(d) - 1))::int as days from rail join runs using (service_id) where d between date '${monday}' and date '${monday}' + 6 group by 1`);
  // Platforms count as their station.
  await c.run(`create table places as with s as (select stop_id, stop_name, try_cast(stop_lat as double) lat, try_cast(stop_lon as double) lon,
      ${stop.has("parent_station") ? "parent_station" : "null::varchar"} up, ${stop.has("stop_timezone") ? "stop_timezone" : "null::varchar"} zone from stops)
    select s.stop_id, coalesce(p.stop_id, s.stop_id) station, coalesce(p.stop_name, s.stop_name) name, coalesce(p.lat, s.lat) lat, coalesce(p.lon, s.lon) lon, coalesce(s.zone, p.zone) zone
    from s left join s p on p.stop_id = s.up`);
  const flag = (name: string) => (time.has(name) ? `coalesce(s.${name}, '0')` : "'0'");
  await c.run(`create table calls as select w.trip_id, try_cast(s.stop_sequence as int) seq, p.station, p.name, s.stop_id, p.lat, p.lon,
      minutes(coalesce(s.arrival_time, s.departure_time)) arrives, minutes(coalesce(s.departure_time, s.arrival_time)) leaves, ${flag("pickup_type")} <> '1' as gets_on, ${flag("drop_off_type")} <> '1' as gets_off
    from stop_times s join week w using (trip_id) left join places p using (stop_id)`);
  const trips = await rows<Raw & { trip_id: string; days: number }>(c, `with legs as (select *, km(lat, lon, lag(lat) over w, lag(lon) over w) step from calls window w as (partition by trip_id order by seq))
    select w.trip_id, w.agency, w.type, w.short, w.long, w.number, w.days, coalesce(sum(step), 0) km, count(*)::int stops, arg_min(l.stop_id, l.seq) as first, [arg_min(l.name, l.seq), arg_max(l.name, l.seq)] ends
    from week w join legs l using (trip_id) group by all`);

  const kept = new Map<string, Train>();
  for (const t of trips) {
    const kind = feed.kind(t);
    if (!kind) continue;
    kept.set(t.trip_id, { railway: feed.railway?.(t, kind) ?? railwayName(t.agency), kind, number: /\d+/.exec(t.number)?.[0] ?? "", days: Number(t.days), stops: [] });
  }
  await c.run("create table kept (trip_id varchar)");
  const append = await c.createAppender("kept");
  for (const id of kept.keys()) append.appendVarchar(id), append.endRow();
  append.closeSync();
  const missing = await rows<{ trip_id: string }>(c, "select distinct trip_id from calls semi join kept using (trip_id) where station is null or lat is null or abs(lat) < 0.01");
  for (const { trip_id } of missing) kept.delete(trip_id);
  if (missing.length) console.log(`::warning::${feed.id}: ${missing.length} trains left out, a stop of theirs has no position`);
  for (const s of await rows<{ trip_id: string; station: string; arrives: number | null; leaves: number | null; gets_on: boolean; gets_off: boolean }>(c, "select trip_id, station, arrives, leaves, gets_on, gets_off from calls semi join kept using (trip_id) order by trip_id, seq")) {
    // A stop with no time is one the train may skip.
    if (s.arrives === null || s.leaves === null || (!s.gets_on && !s.gets_off)) continue;
    kept.get(s.trip_id)?.stops.push({ station: s.station, arrives: s.arrives, leaves: s.leaves, use: s.gets_on && s.gets_off ? 0 : s.gets_on ? 1 : 2 });
  }
  const trains = [...kept.values()].filter((t) => t.stops.length > 1);
  const used = new Set(trains.flatMap((t) => t.stops.map((s) => s.station)));
  const english = await englishNames(c);
  const stations = new Map((await rows<{ station: string; name: string; lat: number; lon: number; zone: string | null }>(c, "select station, any_value(name) as name, any_value(lat) lat, any_value(lon) lon, any_value(zone) as zone from places group by 1")).filter((s) => used.has(s.station)).map((s) => [s.station, { name: english.get(s.station) ?? english.get(s.name) ?? latin(s.name), lat: s.lat, lon: s.lon, ...(s.zone && { zone: s.zone }) }] as const));
  const zone = (await rows<{ z: string }>(c, "select any_value(agency_timezone) z from agency"))[0]!.z;
  return { zone, stations, trains };
}

/** English names of stations whose own are in another alphabet, by stop or by name. */
async function englishNames(c: DuckDBConnection): Promise<Map<string, string>> {
  const has = await rows<{ c: string }>(c, "select column_name c from information_schema.columns where table_name = 'translations'");
  if (!has.length) return new Map();
  const by = has.map((r) => r.c).filter((name) => name === "record_id" || name === "field_value");
  const list = await rows<{ key: string; text: string }>(c, by.map((name) => `select ${name} as key, translation as text from translations where table_name = 'stops' and field_name = 'stop_name' and language = 'en' and ${name} is not null`).join(" union all "));
  return new Map(list.map((r) => [r.key, r.text]));
}

/** The newest date a feed gives for itself: its version, or the dates of the files in it. */
export function madeOn(zip: string): string | undefined {
  const dates = execFileSync("unzip", ["-Z", "-T", zip], { maxBuffer: 1 << 26 }).toString().match(/\b(20\d{6})\.\d{6}\b/g) ?? [];
  const newest = dates.map((d) => d.slice(0, 8)).sort().at(-1);
  return newest && `${newest.slice(0, 4)}-${newest.slice(4, 6)}-${newest.slice(6, 8)}`;
}
export const sizeOf = (path: string) => (existsSync(path) ? statSync(path).size : 0);
export const isZip = (path: string) => sizeOf(path) > 4 && readFileSync(path).subarray(0, 2).toString("latin1") === "PK";
