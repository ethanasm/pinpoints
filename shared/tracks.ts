// The railways that trains run on, for the lines on the map. tools/trains/tracks.ts writes data/tracks.json,
// tools/site/trains.ts makes a smaller file of it, and web/src/side/tracks.ts reads that.
import { km } from "./geo.ts";

/** One piece of track. Longitude and latitude in turn, each the step from the one before, in units of `grid`. */
export type TrackLine = number[];
/** Two stations, then the pieces a train goes over from the first to the second, in order: twice each one's number, plus one if it goes backwards. None when nobody knows. */
export type TrackWay = number[];

export interface TracksFile {
  license: string;
  source: string;
  /** The version of Overture Maps it is from. */
  release: string;
  /** Millionths of a degree. */
  grid: number;
  stations: [lat: number, lon: number][];
  lines: TrackLine[];
  ways: TrackWay[];
}

/** What the site downloads. The stations are numbered as in the towns file, and each way's first is the step from the way before. */
export type SiteTracks = Omit<TracksFile, "stations" | "release">;

interface Spot { lat: number; lon: number }

/** Every two that come one after the other in any of these lists, each once. */
export function stretchesOf(lists: number[][]): [number, number][] {
  const out = new Map<string, [number, number]>();
  for (const list of lists) for (let i = 1; i < list.length; i++) {
    const [a, b] = [Math.min(list[i - 1]!, list[i]!), Math.max(list[i - 1]!, list[i]!)];
    if (a !== b) out.set(`${a} ${b}`, [a, b]);
  }
  return [...out.values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
}

/** A station moves a little when another timetable gives its position. Within this many kilometres it is the same one. */
const SAME = 1;

/** Looks up the pieces between two stations. Undefined when the file has never heard of the two. */
export function trackFinder({ stations, ways }: Pick<TracksFile, "stations" | "ways">): (a: Spot, b: Spot) => number[] | undefined {
  const known = new Map(ways.map(([a, b, ...way]) => [`${a} ${b}`, way]));
  const cells = new Map<string, number[]>();
  const cell = (n: number) => Math.floor(n * 20);
  stations.forEach(([lat, lon], i) => { const key = `${cell(lat)} ${cell(lon)}`; cells.set(key, [...(cells.get(key) ?? []), i]); });
  const seen = new Map<string, number[]>();
  const near = (s: Spot): number[] => {
    const key = `${s.lat} ${s.lon}`;
    let list = seen.get(key);
    if (!list) {
      const off = (i: number) => km(s, { lat: stations[i]![0], lon: stations[i]![1] });
      list = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => cells.get(`${cell(s.lat) + x} ${cell(s.lon) + y}`) ?? [])).filter((i) => off(i) < SAME).sort((i, j) => off(i) - off(j));
      seen.set(key, list);
    }
    return list;
  };
  return (a, b) => {
    for (const i of near(a)) for (const j of near(b)) {
      const way = known.get(`${i} ${j}`);
      if (way) return way;
      const back = known.get(`${j} ${i}`);
      if (back) return backwards(back);
    }
    return undefined;
  };
}
export const backwards = (way: number[]) => way.map((d) => d ^ 1).reverse();
