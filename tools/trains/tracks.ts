// Finds the railway between every two stops of the train data, for the lines on the map. Reads the
// tracks of Overture Maps, which come from OpenStreetMap, and writes data/tracks.json.
//   npm run tracks             only if a train goes somewhere the file has no track for
//   npm run tracks -- --all    anyway
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DuckDBConnection } from "@duckdb/node-api";
import { km } from "../../shared/geo.ts";
import { stretchesOf, trackFinder, type TracksFile } from "../../shared/tracks.ts";
import type { TrainsFile } from "../../shared/trains.ts";
import { files, hasTable, latestRelease, open } from "../data/overture.ts";
import { download } from "./download.ts";
import { faults } from "./faults.ts";
import { FEEDS } from "./feeds.ts";
import { openFeed } from "./gtfs.ts";
import { merge } from "./merge.ts";
import { readPaths, type Path } from "./paths.ts";
import { RailNet, type Rails, type Spot } from "./rails.ts";
import { weave } from "./weave.ts";

const DATA = join(import.meta.dirname, "../../data");
const OUT = join(DATA, "tracks.json");
const CACHE = join(import.meta.dirname, "../../.cache/trains");
/** Where the trains are, west, south, east and north. Tracks in one never lead to another. */
const AREAS: Record<string, [number, number, number, number]> = { america: [-131, 24, -60, 60], europe: [-11, 35, 38, 71], korea: [125, 34, 130, 39], australia: [112, -40, 154, -26] };
/** How far a point left out can be from the line, in metres, and how fine the rest are, in millionths of a degree. */
const TOLERANCE = 100;
const GRID = 500;
/** A way this many times as far as the crow flies, and this many kilometres more, isn't one a train takes: the map of the tracks has a gap. */
const TOO_LONG = [3, 30] as const;

const pairKey = (a: number, b: number) => (a < b ? `${a} ${b}` : `${b} ${a}`);

/** All stations and every two that some train goes between without a stop, with whose trains do. */
function wanted(): { spots: Spot[]; pairs: [number, number][]; railways: Map<string, Set<string>> } {
  const sources = new Map(readdirSync(join(DATA, "trains")).filter((f) => f.endsWith(".json")).sort().map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(DATA, "trains", f), "utf8")) as TrainsFile]));
  const { places, trains } = merge(sources);
  const railways = new Map<string, Set<string>>();
  for (const t of trains) t.calls.forEach((c, i) => { if (i) { const key = pairKey(t.calls[i - 1]!.at, c.at); railways.set(key, (railways.get(key) ?? new Set()).add(t.railway)); } });
  return { railways, spots: places.map(({ lat, lon }) => ({ lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)) })), pairs: stretchesOf(trains.map((t) => t.calls.map((c) => c.at))) };
}

/** Where the railways themselves say their trains go, by pair. */
async function published(spots: Spot[], pairs: [number, number][]): Promise<Map<string, Path>> {
  const out = new Map<string, Path>();
  mkdirSync(CACHE, { recursive: true });
  for (const feed of FEEDS) {
    if (!feed.paths) continue;
    // Usually still there from reading the timetable. Without one, trains there would change track until the next time, so nothing is written.
    const zip = join(CACHE, `${feed.id}.zip`);
    if (!existsSync(zip)) await download(typeof feed.url === "string" ? feed.url : await feed.url(), zip);
    const work = join(CACHE, "work", `${feed.id}-paths`);
    rmSync(work, { recursive: true, force: true });
    const c = await openFeed(zip, work, feed.inside, ["routes", "trips", "stops", "stop_times", "shapes"]);
    try {
      const found = await readPaths(c, spots, pairs);
      for (const [i, path] of found) { const key = pairKey(...pairs[i]!); if (!out.has(key)) out.set(key, path); }
      console.log(`${feed.id}: says how its trains go for ${found.size} stretches`);
      if (!found.size) throw new Error(`${feed.id} no longer says how its trains go. Nothing was written.`);
    } finally {
      c.closeSync();
      rmSync(work, { recursive: true, force: true });
    }
  }
  return out;
}

/** An area's railways, from the local copy, which is made the first time. */
async function railsOf(c: DuckDBConnection, release: string, area: string): Promise<Rails> {
  const table = `rail_${area}`;
  const [west, south, east, north] = AREAS[area]!;
  if (!(await hasTable(c, table))) {
    // Most of the time goes on waiting for the network.
    await c.run("set threads = 24");
    await c.run(`create table ${table} as
      select class, coalesce(array_to_string(flatten(list_transform(rail_flags, lambda f: f."values")), ' '), '') flags, coalesce(names.primary, '') as name, st_aswkb(geometry) wkb
      from read_parquet(${await files(release, "theme=transportation/type=segment")})
      where subtype = 'rail' and class not in ('tram', 'monorail', 'funicular', 'subway', 'light_rail')
        and bbox.xmin between ${west} and ${east} and bbox.ymin between ${south} and ${north}`);
  }
  // Or the rows come in another order each time, and the file with them.
  await c.run("set preserve_insertion_order = true");
  const result = await c.stream(`select class, flags, name, wkb from ${table} where flags not like '%abandoned%' order by wkb, class, flags, name`);
  const [lens, costs]: [number[], number[]] = [[], []];
  let xy = new Int32Array(1 << 20);
  let n = 0;
  for (let chunk = await result.fetchChunk(); chunk?.rowCount; chunk = await result.fetchChunk()) for (const row of chunk.getRows()) {
    const [kind, flags, name, { bytes }] = row as unknown as [string, string, string, { bytes: Uint8Array }];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const points = view.getUint32(5, true);
    if (n + points * 2 > xy.length) { const more = new Int32Array(Math.max(xy.length * 2, n + points * 2)); more.set(xy); xy = more; }
    for (let i = 0; i < points * 2; i++) xy[n++] = Math.round(view.getFloat64(9 + i * 8, true) * 1e6);
    lens.push(points);
    costs.push(costOf(kind, flags, name));
  }
  return { xy: xy.subarray(0, n), lens, costs };
}

const FAST = /\bLGV\b|\bLAV\b|\bHSL\b|high.?speed|hochgeschwindigkeit|schnellfahr|alta velocit|alta velocidad|direttissima|고속/i;
/** How much longer a kilometre of it counts. */
function costOf(kind: string, flags: string, name: string): number {
  const closed = /disused|construction/.test(flags) ? 3 : 1;
  const siding = kind === "unknown" ? 1.4 : 1;
  const freight = flags.includes("freight") && !flags.includes("passenger") ? 1.25 : 1;
  return closed * siding * freight * (FAST.test(name) ? 0.85 : flags.includes("passenger") ? 0.97 : 1);
}

if (import.meta.main) {
  const { spots, pairs, railways } = wanted();
  const old = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, "utf8")) as TracksFile) : null;
  const find = old && trackFinder(old);
  const missing = find ? pairs.filter(([a, b]) => !find(spots[a]!, spots[b]!)) : pairs;
  console.log(`${pairs.length} stretches, ${missing.length} without a track in the file`);
  if (!missing.length && !process.argv.includes("--all")) process.exit(0);

  const paths = await published(spots, pairs);
  const release = await latestRelease();
  const c = await open(`rail-${release}`);
  await c.run("load spatial");
  const out: TracksFile = {
    license: "ODbL-1.0, https://opendatacommons.org/licenses/odbl/1-0/", source: "© OpenStreetMap contributors, Overture Maps Foundation", release,
    grid: GRID, stations: [], lines: [], ways: [],
  };
  const numbers = new Map<number, number>();
  const number = (i: number) => { let n = numbers.get(i); if (n === undefined) { numbers.set(i, (n = out.stations.length)); out.stations.push([spots[i]!.lat, spots[i]!.lon]); } return n; };
  const lost: string[] = [];
  let done = 0;
  for (const area of Object.keys(AREAS)) {
    const [west, south, east, north] = AREAS[area]!;
    const inside = (i: number) => spots[i]!.lon > west && spots[i]!.lon < east && spots[i]!.lat > south && spots[i]!.lat < north;
    // The short ones first: they can only go one way, and the long ones then share their track.
    const own = pairs.filter(([a, b]) => inside(a) && inside(b)).map(([a, b]) => ({ a, b, far: km(spots[a]!, spots[b]!) })).sort((x, y) => x.far - y.far || x.a - y.a || x.b - y.b);
    done += own.length;
    const ids = [...new Set(own.flatMap((p) => [p.a, p.b]))].sort((x, y) => x - y);
    const at = new Map(ids.map((id, i) => [id, i]));
    const net = new RailNet(await railsOf(c, release, area), ids.map((id) => spots[id]!));
    const found: { a: number; b: number; from: number; to: number; way: number[] }[] = [];
    for (const { a, b, far } of own) {
      const [from, to] = [at.get(a)!, at.get(b)!];
      const whose = [...railways.get(pairKey(a, b))!];
      const way = net.route(from, to, far * 1000, whose, paths.get(pairKey(a, b)));
      const long = way ? net.length(way) / 1000 : Infinity;
      if (!way || (long > far * TOO_LONG[0] && long > far + TOO_LONG[1])) { lost.push(`${spots[a]!.lat},${spots[a]!.lon} to ${spots[b]!.lat},${spots[b]!.lon}`); out.ways.push([number(a), number(b)]); continue; }
      net.use(way, whose);
      found.push({ a, b, from, to, way });
    }
    const { pieces, ways } = weave(net, found, TOLERANCE);
    const start = out.lines.length;
    for (const points of pieces) {
      let [x, y] = [0, 0];
      out.lines.push(points.flatMap(([px, py]) => { const [u, v] = [Math.round(px / GRID), Math.round(py / GRID)]; const step = [u - x, v - y]; [x, y] = [u, v]; return step; }));
    }
    found.forEach(({ a, b }, i) => out.ways.push([number(a), number(b), ...ways[i]!.map((d) => d + start * 2)]));
    console.log(`${area}: ${own.length} stretches on ${pieces.length} pieces of track`);
  }
  if (done < pairs.length) console.log(`::warning::${pairs.length - done} stretches are outside every area in AREAS`);
  if (lost.length) console.log(`No track for ${lost.length}, drawn straight: ${lost.slice(0, 20).join("; ")}`);
  const wrong = faults(out);
  if (wrong.length) throw new Error(`Nothing was written: ${wrong.slice(0, 10).join("; ")}`);
  // A line for each, so that a change is easy to see.
  const list = (rows: number[][]) => `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]`;
  const { stations, lines, ways, ...head } = out;
  writeFileSync(OUT, `${JSON.stringify(head).slice(0, -1)},\n"stations":${list(stations)},\n"lines":${list(lines)},\n"ways":${list(ways)}}\n`);
  c.disconnectSync();
}
