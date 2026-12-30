// Builds data/trains/ and data/stations.json from the railways' published timetables. Run weekly by
// .github/workflows/trains.yml, or by hand with `npm run trains`.
//
//   build.ts [folder]        the folder has the timetables that need a login, from private.ts
//   --only de,fr             reads only these sources
//   --today 2026-12-29       pretends it is another day
//   --accept                 publishes even if a check fails
//
// A source that can't be read, or that looks wrong, keeps its last good file. Its name goes to
// .cache/trains/held.txt, so that the workflow can say so once the rest is published.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spotKey, type SpotRow, type StationsFile, type TrainsFile } from "../../shared/trains.ts";
import type { Hotel } from "../../shared/data.ts";
import { locate, type Division } from "../data/geo.ts";
import { latestRelease, open } from "../data/overture.ts";
import { getText } from "../data/fetch.ts";
import { readBritish } from "./british.ts";
import { download } from "./download.ts";
import { FEEDS, type Feed } from "./feeds.ts";
import { count, problems, wrongRoutes } from "./gates.ts";
import { madeOn, openFeed, readWeek, weeksOf, type Timetable } from "./gtfs.ts";
import { KNOWN } from "./known.ts";
import { merge, spotOf } from "./merge.ts";
import { pack, stationName } from "./pack.ts";
import { townOf } from "./towns.ts";
import { candidates } from "./weeks.ts";

const DATA = join(import.meta.dirname, "../../data");
const OUT = join(DATA, "trains");
const CACHE = join(import.meta.dirname, "../../.cache/trains");
const NAPTAN = "https://naptan.api.dft.gov.uk/v1/access-nodes?dataFormat=csv&atcoAreaCodes=910";
/** A week counts as whole when it has at least this share of the fullest one's trains. */
const WHOLE = 0.9;

const args = process.argv.slice(2);
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const today = option("--today") ?? new Date().toISOString().slice(0, 10);
const only = option("--only")?.split(",");
const accept = args.includes("--accept");
const folder = args.find((a, i) => !a.startsWith("--") && !["--today", "--only"].includes(args[i - 1]!));
const unknown = only?.filter((id) => id !== "gb" && !FEEDS.some((f) => f.id === id));
if (unknown?.length) throw new Error(`No source is called ${unknown.join(" or ")}`);
mkdirSync(OUT, { recursive: true });
mkdirSync(CACHE, { recursive: true });

const old = new Map(readdirSync(OUT).filter((name) => name.endsWith(".json")).map((name) => [name.slice(0, -5), JSON.parse(readFileSync(join(OUT, name), "utf8")) as TrainsFile]));
const mondays = candidates(today);
const held = new Map<string, string>();
const hold = (id: string, why: string) => {
  held.set(id, why);
  console.log(`::error::${id}: ${why}. ${old.has(id) ? "Its last good file stays" : "It is left out"}.`);
};

// --- Read each source ---
const GB: Feed = {
  id: "gb", country: "GB", url: "", license: "Open Government Licence v3.0, https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
  source: "Contains information of Network Rail Infrastructure Limited. Station positions from NaPTAN, Department for Transport", kind: () => undefined,
};
const read = new Map<string, { feed: Feed; timetable: Timetable; week: string }>();

async function readFeed(feed: Feed): Promise<void> {
  if (feed.id === "gb") {
    const { week, timetable, lost } = await readBritish(join(folder ?? CACHE, "gb.json.gz"), await getText(NAPTAN), mondays);
    if (lost.length) console.log(`::warning::gb: stops with no position, so left out: ${lost.sort().join(", ")}`);
    read.set("gb", { feed, timetable, week });
    return;
  }
  const inFolder = folder && existsSync(join(folder, `${feed.id}.zip`)) ? join(folder, `${feed.id}.zip`) : undefined;
  // The Victorian archive holds two sources, so it is kept under its address.
  const url = typeof feed.url === "string" ? feed.url : await feed.url();
  const zip = inFolder ?? join(CACHE, `${feed.inside ? "victoria" : feed.id}.zip`);
  if (!inFolder) {
    if (feed.headers) throw new Error("its timetable wasn't downloaded");
    await download(url, zip);
  }
  const work = join(CACHE, "work", feed.id);
  rmSync(work, { recursive: true, force: true });
  const c = await openFeed(zip, work, feed.inside);
  try {
    const { count: trains, until } = await weeksOf(c, mondays);
    const most = Math.max(...trains.values());
    const week = mondays.find((monday) => trains.get(monday)! >= WHOLE * most);
    if (!most || !week) throw new Error(`no trains in the next weeks, its timetable ends ${until || "before them"}`);
    const timetable = await readWeek(c, feed, week);
    if (feed.dated) timetable.made = madeOn(zip);
    read.set(feed.id, { feed, timetable, week });
  } finally {
    c.closeSync();
    rmSync(work, { recursive: true, force: true });
  }
}

for (const feed of [...FEEDS, GB]) {
  if (only && !only.includes(feed.id)) continue;
  try {
    const start = Date.now();
    await readFeed(feed);
    console.log(`${feed.id}: read in ${Math.round((Date.now() - start) / 1000)} s`);
  } catch (error) {
    hold(feed.id, (error as Error).message.split("\n")[0]!);
  }
}

// --- Which country and town each station is in ---
const saved: SpotRow[] = existsSync(join(DATA, "stations.json")) ? (JSON.parse(readFileSync(join(DATA, "stations.json"), "utf8")) as StationsFile).stations : [];
const spots = new Map(saved.map((s) => [spotKey(s[0], s[1]), s]));
const names = new Map<string, { names: string[]; lat: number; lon: number; country: string }>();
const note = (name: string, lat: number, lon: number, country: string) => {
  const key = spotKey(lat, lon);
  const spot = names.get(key) ?? { names: [], lat, lon, country };
  // Every source's name for it, since any of them can have the town in it.
  if (!spot.names.includes(name)) spot.names.push(name);
  names.set(key, spot);
};
for (const { feed, timetable } of read.values()) {
  for (const id of new Set(timetable.trains.flatMap((t) => t.stops.map((s) => s.station)))) {
    const { name, lat, lon } = timetable.stations.get(id)!;
    // Rounded as the files are, or some would fall on the other side of the key.
    note(stationName(name), Number(lat.toFixed(4)), Number(lon.toFixed(4)), feed.country);
  }
}
// Files that stay as they are need their stations too.
for (const file of old.values()) for (const [name, lat, lon] of file.stations) note(name, lat, lon, file.country);
const fresh = [...names].filter(([key]) => !spots.has(key));
if (fresh.length) {
  console.log(`Looking up ${fresh.length} new stations`);
  const release = await latestRelease();
  const c = await open(release);
  const { hits, divisions, countries } = await locate(c, release, fresh.map(([id, s]) => ({ id, lat: s.lat, lon: s.lon, country: s.country, city: "" }) as Hotel));
  c.closeSync();
  const by = new Map(divisions.map((d) => [d.id, d]));
  const around = new Map<string, Division[]>();
  // A station on the shore can be just outside the coastline.
  const ashore = new Set(hits.filter((h) => h.how === "land").map((h) => h.hotel));
  for (const { hotel, division, how } of hits) if (how === (ashore.has(hotel) ? "land" : "sea")) around.set(hotel, [...(around.get(hotel) ?? []), by.get(division)!]);
  for (const [key, s] of fresh) {
    const country = countries.get(key) ?? s.country;
    spots.set(key, townOf(s.names, s.lat, s.lon, around.get(key) ?? [], country));
  }
}
const spotAt = (lat: number, lon: number) => spots.get(spotKey(lat, lon));

// --- Check each against its last one ---
const now = new Map(old);
for (const [id, { feed, timetable, week }] of read) {
  const { file, dropped } = pack(feed, timetable, week, today, (lat, lon) => spotAt(lat, lon)?.[4]);
  if (dropped.length) console.log(`::warning::${id}: ${dropped.length} trains left out for impossible times, such as ${dropped.slice(0, 3).join(", ")}`);
  const wrong = problems(file, old.get(id));
  if (wrong.length && !accept) {
    hold(id, wrong.join(", and "));
    continue;
  }
  if (wrong.length) console.log(`::warning::${id}: ${wrong.join(", and ")}. Published anyway.`);
  now.set(id, file);
}

// --- Check them together ---
const townAt = (all: typeof now) => {
  const merged = merge(all);
  return { merged, town: merged.places.map((p) => { const s = spotOf(p, spots); return s ? `${s[2]}, ${s[4]}` : ""; }) };
};
let { merged, town } = townAt(now);
// Putting an old file back can upset another route, so this goes on until nothing more is held.
for (let again = true; again;) {
  again = false;
  for (const { feeds, why } of wrongRoutes(merged, town, KNOWN, new Set(now.keys()))) {
    const suspects = accept ? [] : feeds.filter((id) => read.has(id) && !held.has(id));
    if (!suspects.length) console.log(`::warning::${why}`);
    for (const id of suspects) {
      hold(id, why);
      if (old.has(id)) now.set(id, old.get(id)!);
      else now.delete(id);
      again = true;
    }
  }
  if (again) ({ merged, town } = townAt(now));
}

// --- Write ---
const lines = (head: object, lists: Record<string, object[]>) => `${JSON.stringify(head).slice(0, -1)}${Object.entries(lists).map(([key, items]) => `,"${key}":[\n${items.map((item) => JSON.stringify(item)).join(",\n")}\n]`).join("")}}\n`;
const keep = new Set<string>();
for (const [id, file] of now) {
  for (const [, lat, lon] of file.stations) keep.add(spotKey(lat, lon));
  if (file === old.get(id)) continue;
  const { stations, trains, ...head } = file;
  writeFileSync(join(OUT, `${id}.json`), lines(head, { stations, trains }));
}
const stations = [...spots].filter(([key]) => keep.has(key)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, s]) => s);
const head: Omit<StationsFile, "stations"> = { license: "ODbL-1.0, https://opendatacommons.org/licenses/odbl/1-0/", source: "© OpenStreetMap contributors, Overture Maps Foundation. See NOTICE.md." };
writeFileSync(join(DATA, "stations.json"), lines(head, { stations }));
writeFileSync(join(CACHE, "held.txt"), [...held].map(([id, why]) => `${id}: ${why}\n`).join(""));

for (const [id, file] of [...now].sort()) {
  const { week, railways } = count(file);
  console.log(`${id}: ${week} trains in the week from ${file.week}, read ${file.read}. ${[...railways].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, n]) => `${name} ${n}`).join(", ")}`);
}
console.log(`${merged.places.length} stations and ${merged.trains.length} trains together. ${merged.repeats} a week were in two sources and ${merged.joined} were joined at a border.`);
if (!now.size) process.exit(1);
