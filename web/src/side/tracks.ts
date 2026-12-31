// The lines a map of routes draws: along the railway where that is known, with track that several routes
// share drawn once, and otherwise straight or curved from place to place. Pure, for the site and the iPhone app.
import { backwards, type SiteTracks } from "../../../shared/tracks.ts";
import { arc } from "./arcs.ts";
import type { Place, Scene } from "./scene.ts";

type Point = [lon: number, lat: number];
type Lines = Pick<Scene, "routes" | "fast">;
type Spot = Pick<Place, "lat" | "lon">;
export interface Drawn {
  points: Point[];
  /** The places and the routes to light it up for. */
  on: string[];
}

export class Tracks {
  /** Every piece of track, each once. */
  readonly lines: Point[][];
  private readonly ways = new Map<string, number[]>();

  /** `stations` are all of them, in the order of the towns file. */
  constructor({ lines, ways, grid }: SiteTracks, stations: Spot[]) {
    this.lines = lines.map((steps) => {
      let [x, y] = [0, 0];
      const points: Point[] = [];
      for (let i = 0; i < steps.length; i += 2) { x += steps[i]!; y += steps[i + 1]!; points.push([(x * grid) / 1e6, (y * grid) / 1e6]); }
      return points;
    });
    let from = 0;
    for (const [step, to, ...way] of ways) {
      from += step!;
      this.ways.set(key(stations[from]!, stations[to!]!), way);
    }
  }

  /** The pieces of track between two stations in order, as in shared/tracks.ts. */
  private way(a: Spot, b: Spot): number[] {
    const back = this.ways.get(key(b, a));
    return this.ways.get(key(a, b)) ?? (back ? backwards(back) : []);
  }
  /** The whole way from one station to the next, for something that moves along it. Straight when there is no track. */
  path(a: Spot, b: Spot): Point[] {
    const way = this.way(a, b).flatMap((d, i) => { const line = this.lines[d >> 1]!; return (d & 1 ? [...line].reverse() : line).slice(i ? 1 : 0); });
    return way.length ? way : [[a.lon, a.lat], [b.lon, b.lat]];
  }

  draw({ routes, fast = [] }: Lines): Drawn[] {
    const pieces = new Map<number, Set<string>>();
    const straight: Drawn[] = [];
    for (const [i, [a, b, on = []]] of [...routes, ...fast].entries()) {
      const ids = [a.id, b.id, ...on.map((o) => o.id)];
      const way = this.way(a, b);
      if (!way.length && i < routes.length) straight.push({ points: [[a.lon, a.lat], [b.lon, b.lat]], on: ids });
      for (const d of way) {
        const own = pieces.get(d >> 1) ?? new Set();
        pieces.set(d >> 1, own);
        for (const id of ids) own.add(id);
      }
    }
    return [...[...pieces].map(([n, on]) => ({ points: this.lines[n]!, on: [...on] })), ...straight];
  }
}
const key = (a: Spot, b: Spot) => `${a.lat},${a.lon} ${b.lat},${b.lon}`;

/** What to draw for a scene. `tracks` is "loading" until it is known whether there are any, and nothing is drawn until then, so that no line jumps. */
export function drawn(lines: Lines, curved: boolean, tracks?: Tracks | "loading"): Drawn[] {
  if (tracks === "loading") return [];
  if (tracks) return tracks.draw(lines);
  return lines.routes.map(([a, b, on = []]) => ({ points: curved ? arc(a, b) : [[a.lon, a.lat], [b.lon, b.lat]], on: [a.id, b.id, ...on.map((o) => o.id)] }));
}
