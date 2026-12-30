// Turns the train data into the files the Trains side downloads. Anything wrong with that data leaves
// the Trains side out of the build, and the rest as it was.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CHAINS } from "../../shared/chains.ts";
import type { Hotel } from "../../shared/data.ts";
import { km } from "../../shared/geo.ts";
import type { LineRow, LinesFile, StopRow, TownRow, TownsFile } from "../../shared/packed.ts";
import { fold, slug, townId } from "../../shared/text.ts";
import { stretchesOf, trackFinder, type SiteTracks, type TracksFile } from "../../shared/tracks.ts";
import { spotKey, tooOld, type StationsFile, type TrainsFile } from "../../shared/trains.ts";
import { WITHOUT_LICENSE } from "./paid.ts";
import { merge, spotOf, type Place } from "../trains/merge.ts";

/** A mile, in kilometres: how far from its station a hotel still counts. */
const WALK = 1.61;
/** Towns with the same name further apart than this, in kilometres, are two towns. */
const APART = 60;
/** The file for trains put together from two sources. */
const JOINED = "joined";

/** Small stations known for the city they are the nearest to. */
const NEAREST: Record<string, string> = { "emeryville-us": "San Francisco" };

/** Stations whose own names are two languages at once, or say little. */
const CALLED: Record<string, [test: RegExp, name: string][]> = {
  "Brussels BE": [[/Midi/, "Midi"], [/Nord|Noord/, "Nord"], [/Centr/, "Central"], [/Luxemb/, "Luxembourg"], [/Schuman/, "Schuman"], [/Chap/, "Chapelle"], [/Congr/, "Congrès"], [/Schaerbeek/, "Schaerbeek"]],
  "New York US": [[/Moynihan/, "Penn Station"]],
  "Copenhagen DK": [[/ H$/, "Central"]],
  "Oslo NO": [[/ S$/, "Central"]],
  "Hamburg DE": [[/FlixTrain/, "Hbf"]],
  "Leipzig DE": [[/FlixTrain/, "Hbf"]],
  "London GB": [[/London Bridge/, "London Bridge"], [/St-?\s?Pancras/i, "St Pancras"]],
  "Madrid ES": [[/Atocha/, "Atocha"], [/Chamart/, "Chamartín"]],
};

/** Stations that Amtrak gives only the city's name, by where they are. */
const AT: [lat: number, lon: number, name: string][] = [[42.352, -71.055, "South Station"], [42.347, -71.075, "Back Bay"], [42.366, -71.061, "North Station"], [34.193, -118.354, "Airport"]];

/** What a station is called inside its town: "Gare de Lyon" for "Paris Gare de Lyon Hall 1 - 2". */
export function nameWithin(all: { feed: string; name: string }[], home: string, town: string, alias: string[], country: string): string {
  const names = [...all].sort((a, b) => Number(b.feed === home) - Number(a.feed === home)).map((n) => n.name);
  for (const [test, name] of CALLED[`${town} ${country}`] ?? []) if (names.some((n) => test.test(n))) return name;
  // Belgium gives both languages: the half with the town's own name in it.
  const halves = names[0]!.split(" / ");
  const half = halves.length > 1 ? [town, ...alias].map((own) => halves.find((h) => fold(h).startsWith(fold(own)))).find(Boolean) : undefined;
  let name = (half ?? halves[0]!)
    .replace(/ Hall \d.*$/, "").replace(/ Bourg\. Pays d'Auv\.$/, "").replace(/ \([A-Z]{2}\)$/, "")
    .replace(/^S\+U |^S (?=\p{Lu})/u, "").replace(/ Bhf\b/, "").replace(/ Stn Transwa .*$| (?:Amtrak )?Sta(?:tion)?$| Amtrak$| (?:Railway|stasjon|station|Bf|Bahnhof|St\.)$/, "").replace(/^Estación de tren /, "").trim();
  for (const own of [town, town, ...alias]) {
    const start = name.slice(0, own.length);
    if (fold(start) === fold(own) && /^(?:$|[\s,(-])/.test(name.slice(own.length))) { name = name.slice(own.length).trim(); continue; }
    if (name.endsWith(`(${own})`)) { name = name.slice(0, -own.length - 2); break; }
  }
  name = name.replace(/^S\.\s?(?=(?:Maria|Lucia)\b)/, "Santa ").replace(/^S\.(?=\S)/, "San ").replace(/\bHauptbahnhof$|\bHBF$/, "Hbf");
  return name.replace(/^\s*(?:stasjon|station|Railway|Halt|H|St\.)$/, "").replace(/^\s*\((?:Main|Oder|M|Westf|Saale|Breisgau)\)/, "").replace(/^[\s,–-]+|[\s,–(-]+$/g, "").replace(/^\(([^()]+)\)$/, "$1");
}

const called = (place: Place, town: string, alias: string[], country: string): string => {
  const known = AT.find(([lat, lon]) => km({ lat, lon }, place) < 0.5);
  const name = known?.[2] ?? nameWithin(place.names, country.toLowerCase(), town, alias, country);
  return name || (place.names.every((n) => n.feed === "brightline") ? "Brightline" : "");
};

/** The stations as towns, in order of id, and where each place of the merge went. */
function townsOf(places: Place[], used: Set<number>, stations: StationsFile): { towns: { row: TownRow; places: number[] }[]; at: Map<number, number> } {
  const spots = new Map(stations.stations.map((s) => [spotKey(s[0], s[1]), s]));
  const groups = new Map<string, { town: string; where: string; country: string; alias: Set<string>; places: number[] }[]>();
  places.forEach((place, i) => {
    if (!used.has(i)) return;
    const spot = spotOf(place, spots);
    const [town, where, country, alias] = spot ? [spot[2] || place.names[0]!.name, spot[3], spot[4], spot[5]] : [place.names[0]!.name, "", "", []];
    const same = groups.get(`${country} ${town}`) ?? [];
    // One station can be near two groups that aren't near each other: then all three are one town.
    const near = same.filter((g) => g.places.some((p) => km(places[p]!, place) < APART));
    const all = { town, where, country, ...near[0], alias: new Set([...near.flatMap((g) => [...g.alias]), ...alias]), places: [...near.flatMap((g) => g.places), i] };
    groups.set(`${country} ${town}`, [...same.filter((g) => !near.includes(g)), all]);
  });
  const ids = new Set<string>();
  const out: { row: TownRow; places: number[] }[] = [];
  for (const same of groups.values()) for (const g of same) {
    const tail = `-${g.country.toLowerCase()}`;
    const [lat, lon] = [places[g.places[0]!]!.lat, places[g.places[0]!]!.lon];
    const id = [townId(g.town, g.country), `${slug(g.town)}-${slug(g.where)}${tail}`, `${slug(g.town)}-${lat.toFixed(1)}-${lon.toFixed(1)}${tail}`, `place-${lat.toFixed(3)}-${lon.toFixed(3)}${tail}`].find((id, n) => (n || same.length === 1) && !id.startsWith("-") && !ids.has(id))!;
    ids.add(id);
    // The station its own country calls the main one is nobody's to say, so they go by name.
    const named = g.places.map((p) => ({ p, name: called(places[p]!, g.town, [...g.alias], g.country) })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : places[a.p]!.lat - places[b.p]!.lat));
    out.push({
      places: named.map((n) => n.p),
      row: [id, g.town, g.where, g.country, [...g.alias], named.map(({ p, name }): StopRow => [name, Number(places[p]!.lat.toFixed(4)), Number(places[p]!.lon.toFixed(4)), places[p]!.ahead])],
    });
    if (NEAREST[id]) out.at(-1)!.row[6] = NEAREST[id];
  }
  out.sort((a, b) => (a.row[0] < b.row[0] ? -1 : 1));
  const at = new Map(out.flatMap((t) => t.places).map((p, i) => [p, i]));
  return { towns: out, at };
}

export function packTrains(all: Map<string, TrainsFile>, stations: StationsFile, hotels: Hotel[], today: string): Map<string, string> {
  // One that is too old to show can't take the place of another source's copy of the same train.
  const files = new Map([...all].filter(([, f]) => !tooOld(f, today)));
  if (!files.size) throw new Error("no train data is recent enough");
  const old = [...all].filter(([id]) => !files.has(id)).map(([id, f]): [string, string] => [id, f.country]);
  const { places, trains } = merge(files);
  const { towns, at } = townsOf(places, new Set(trains.flatMap((t) => t.calls.map((c) => c.at))), stations);

  const sorted = [...hotels].sort((a, b) => a.lat - b.lat);
  const lats = sorted.map((h) => h.lat);
  const first = (lat: number) => { let [low, high] = [0, lats.length]; while (low < high) { const mid = (low + high) >> 1; if (lats[mid]! < lat) low = mid + 1; else high = mid; } return low; };
  for (const { row } of towns) for (const stop of row[5]) {
    const spot = { lat: stop[1], lon: stop[2] };
    const counts = CHAINS.map(() => 0);
    for (let i = first(spot.lat - 0.02); i < sorted.length && lats[i]! < spot.lat + 0.02; i++) if (km(spot, sorted[i]!) <= WALK) counts[CHAINS.findIndex((c) => c.id === sorted[i]!.chain)]!++;
    if (counts.some(Boolean)) stop[4] = counts;
  }

  const rows = new Map<string, Map<string, LineRow>>();
  for (const t of trains) {
    const start = t.calls[0]!.leaves;
    const nums = t.calls.map((c) => at.get(c.at)!);
    const stops = nums.map((n, i) => n - (nums[i - 1] ?? 0));
    // From the stop before to here, then the wait. The first has neither, and the last no wait.
    const times = t.calls.flatMap((c, i) => (i ? [c.arrives - t.calls[i - 1]!.leaves, ...(i < t.calls.length - 1 ? [c.leaves - c.arrives] : [])] : []));
    const use = t.calls.some((c) => c.use) ? t.calls.map((c) => c.use).join("") : "";
    const parts = (t.parts?.length ?? 0) > 1 ? t.parts!.sort() : undefined;
    const file = parts ? JOINED : t.feed;
    const own = rows.get(file) ?? new Map<string, LineRow>();
    rows.set(file, own);
    const key = JSON.stringify([t.railway, t.kind, stops, times, use, parts]);
    const row: LineRow = own.get(key) ?? [t.railway, t.kind, stops, times, [], use];
    if (parts) row[6] = parts;
    own.set(key, row);
    // Britain's are signalling codes that no passenger sees, so trains that differ only by them are one row.
    const number = t.feed === "gb" ? "" : t.number;
    const same = number ? undefined : row[4].find((r) => r[0] === start && !r[2] && !(r[1] & t.days));
    if (same) same[1] |= t.days;
    else row[4].push([start, t.days, number]);
  }
  const out = new Map<string, string>();
  const townsFile: TownsFile = {
    license: "ODbL-1.0, https://opendatacommons.org/licenses/odbl/1-0/",
    source: "© OpenStreetMap contributors, Overture Maps Foundation and the timetables in this folder. More at https://github.com/ethanasm/pinpoints/blob/main/NOTICE.md",
    ...(old.length && { old }),
    // An id that is only the name again is left out, which takes a sixth off this file.
    towns: towns.map(({ row: [id, name, where, country, ...rest] }): TownRow => [id === townId(name, country) ? "" : id, name, where, country, ...rest]),
  };
  out.set("towns.json", JSON.stringify(townsFile));
  const newest = [...files.values()].map((f) => f.week).sort().at(-1)!;
  for (const [id, own] of [...rows].sort()) {
    const lines = [...own.values()].map((row): LineRow => { row[4].sort((a, b) => a[0] - b[0] || a[1] - b[1]); return row; });
    const file = files.get(id);
    const packed: LinesFile = file
      ? { id, source: file.source, license: file.license, country: file.country, week: file.week, read: file.read, ...(file.asOf && { asOf: file.asOf }), trains: lines }
      // Some have a part from an ODbL source, so all are offered on its terms.
      : { id, source: "Trains put together from two or more of the other files here, each named with its train", license: "ODbL-1.0, https://opendatacommons.org/licenses/odbl/1-0/", country: "", week: newest, read: [...files.values()].map((f) => f.read).sort().at(-1)!, trains: lines };
    out.set(`${id}.json`, JSON.stringify(packed));
  }
  return out;
}

/** The track under every stretch that some train here runs over, by the numbers of its stations. */
export function packTracks(files: Map<string, string>, { license, source, grid, ...known }: TracksFile): string {
  const stops = (JSON.parse(files.get("towns.json")!) as TownsFile).towns.flatMap((t) => t[5]);
  const lists = [...files].filter(([name]) => name !== "towns.json").flatMap(([, body]) => (JSON.parse(body) as LinesFile).trains.map((row) => { let at = 0; return row[2].map((step) => (at += step)); }));
  const find = trackFinder(known);
  const spot = (i: number) => ({ lat: stops[i]![1], lon: stops[i]![2] });
  const lines: number[][] = [];
  const numbers = new Map<number, number>();
  const ways: number[][] = [];
  let last = 0;
  for (const [a, b] of stretchesOf(lists)) {
    const way = find(spot(a), spot(b));
    if (!way?.length) continue;
    ways.push([a - last, b, ...way.map((d) => {
      let n = numbers.get(d >> 1);
      if (n === undefined) { n = lines.length; numbers.set(d >> 1, n); lines.push(known.lines[d >> 1]!); }
      return n * 2 + (d & 1);
    })]);
    last = a;
  }
  return JSON.stringify({ license, source, grid, lines, ways } satisfies SiteTracks);
}

/** Who each timetable is from, for the page about the site: country code, source, licence. */
export type TrainCredit = [country: string, source: string, license: string];

/** The same goes for the App Store, which can ask for one. The free site credits them, but the app does without. */
export const NOT_IN_APP = WITHOUT_LICENSE;

/** The packed files from the committed data, the railways under those trains, and a folder name that changes when the trains do. The railways have a name of their own, or the app would fetch its trains again for them. Null when there are none to show. */
export function packCommittedTrains(folder = join(import.meta.dirname, "../../data"), today = new Date().toISOString().slice(0, 10), without: string[] = []): { version: string; files: Map<string, string>; tracks: { name: string; body: string } | null; credits: TrainCredit[] } | null {
  const read = <T>(name: string) => JSON.parse(readFileSync(join(folder, name), "utf8")) as T;
  if (!existsSync(join(folder, "trains")) || !existsSync(join(folder, "stations.json"))) return null;
  try {
    const sources = new Map(readdirSync(join(folder, "trains")).filter((f) => f.endsWith(".json") && !without.includes(f.slice(0, -5))).sort().map((f) => [f.slice(0, -5), read<TrainsFile>(`trains/${f}`)]));
    const files = packTrains(sources, read<StationsFile>("stations.json"), read<{ hotels: Hotel[] }>("hotels.json").hotels, today);
    // Without it the lines are straight, and all the rest is as it was.
    let tracks: { name: string; body: string } | null = null;
    try {
      if (existsSync(join(folder, "tracks.json"))) {
        const body = packTracks(files, read<TracksFile>("tracks.json"));
        tracks = { name: `tracks-${createHash("sha256").update(body).digest("hex").slice(0, 10)}.json`, body };
      }
    } catch (error) {
      console.warn(`::warning::Built with straight train lines: ${error instanceof Error ? error.message : error}`);
    }
    const hash = createHash("sha256");
    for (const [name, body] of files) hash.update(name).update(body);
    const version = `trains-${hash.digest("hex").slice(0, 10)}`;
    const credits = new Map([...sources].filter(([id]) => files.has(`${id}.json`)).map(([, f]) => [`${f.country} ${f.source}`, [f.country, f.asOf ? `${f.source}, from ${new Date(f.asOf).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })} and not updated since` : f.source, f.license] as TrainCredit]));
    return { version, files, tracks, credits: [...credits.values()] };
  } catch (error) {
    console.warn(`::warning::Built without trains: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}
