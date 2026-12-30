// Reads which railway a feed says its trains take from stop to stop, where it has that and it can be
// trusted (`paths` in feeds.ts). tracks.ts keeps to it, since the shortest way isn't always theirs.
import type { DuckDBConnection } from "@duckdb/node-api";
import { apart, type Spot } from "./rails.ts";
import { trackFinder } from "../../shared/tracks.ts";

export type Path = Spot[];

/** The part of a train's path between each two of its stops. */
export function cut(path: Path, stops: Spot[]): Path[] {
  let last = 0;
  const at = stops.map((s) => {
    let [least, best] = [Infinity, last];
    for (let i = last; i < path.length; i++) {
      const off = apart(s.lon * 1e6, s.lat * 1e6, path[i]!.lon * 1e6, path[i]!.lat * 1e6);
      if (off < least) [least, best] = [off, i];
    }
    return (last = best);
  });
  return at.slice(1).map((end, i) => path.slice(at[i]!, end + 1));
}

/** The path between each of these pairs of stations that most of the feed's trains take, by the pair's place in the list. */
export async function readPaths(c: DuckDBConnection, spots: Spot[], pairs: [number, number][]): Promise<Map<number, Path>> {
  const rows = async <T>(sql: string) => (await c.runAndReadAll(sql)).getRowObjectsJson() as T[];
  const find = trackFinder({ stations: spots.map((s) => [s.lat, s.lon]), ways: pairs.map(([a, b], i) => [a, b, i * 2]) });
  const where = new Map((await rows<{ id: string; lat: number; lon: number }>("select stop_id id, try_cast(stop_lat as double) lat, try_cast(stop_lon as double) lon from stops where try_cast(stop_lat as double) is not null")).map((s) => [s.id, s]));
  await c.run("create table shaped as select trip_id, shape_id from trips join routes using (route_id) where shape_id is not null and (try_cast(route_type as int) = 2 or try_cast(route_type as int) between 100 and 117)");
  const patterns = await rows<{ shape: string; stops: string; n: number }>(`select shape_id shape, stops, count(*)::int n from
    (select any_value(shape_id) shape_id, string_agg(stop_id, chr(31) order by try_cast(stop_sequence as int)) stops from stop_times join shaped using (trip_id) group by trip_id) group by all order by n desc, shape, stops`);
  // Each pair takes the path of the trains there are most of.
  const wanted = new Map<string, { stops: Spot[]; pairs: { after: number; pair: number }[] }[]>();
  const taken = new Set<number>();
  for (const { shape, stops: list } of patterns) {
    const stops = list.split("\x1f").flatMap((id) => where.get(id) ?? []);
    const own: { after: number; pair: number }[] = [];
    for (let i = 1; i < stops.length; i++) {
      const pair = find(stops[i - 1]!, stops[i]!)?.[0];
      if (pair === undefined || taken.has(pair >> 1)) continue;
      taken.add(pair >> 1);
      own.push({ after: i - 1, pair: pair >> 1 });
    }
    if (own.length) wanted.set(shape, [...(wanted.get(shape) ?? []), { stops, pairs: own }]);
  }
  await c.run("create table chosen (shape_id varchar)");
  const append = await c.createAppender("chosen");
  for (const id of wanted.keys()) append.appendVarchar(id), append.endRow();
  append.closeSync();
  const paths = new Map<string, Path>();
  for (const p of await rows<{ shape: string; lat: number; lon: number }>("select shape_id shape, shape_pt_lat::double lat, shape_pt_lon::double lon from shapes semi join chosen using (shape_id) order by shape_id, try_cast(shape_pt_sequence as double)")) {
    const path = paths.get(p.shape);
    if (path) path.push(p); else paths.set(p.shape, [p]);
  }
  const out = new Map<number, Path>();
  for (const [shape, lists] of wanted) for (const { stops, pairs: own } of lists) {
    const parts = cut(paths.get(shape) ?? [], stops);
    for (const { after, pair } of own) if ((parts[after]?.length ?? 0) > 1) out.set(pair, parts[after]!);
  }
  return out;
}
