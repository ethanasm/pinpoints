// Turns the ways trains take into pieces of track, each kept once however many trains share it. Pure.
import { apart, type RailNet } from "./rails.ts";

type Point = [x: number, y: number];
export interface Piece { points: Point[] }
export interface Woven {
  pieces: Point[][];
  /** The pieces of each way, in order: twice the number, plus one when it goes backwards. */
  ways: number[][];
}

/** Points where tracks meet this close together, in metres, are one. */
const THROAT = 200;
/** All of a station's own ends are one point, unless they are further apart than this. */
const STATION = 800;
/** Two tracks between the same points that never get this far apart are one line. */
const TWIN = 200;

export function weave(net: RailNet, ways: { from: number; to: number; way: number[] }[], tolerance: number): Woven {
  // --- Where pieces have to start and end ---
  const degree = new Map<number, number>();
  const used = new Set(ways.flatMap((w) => w.way.map((d) => d >> 1)));
  for (const e of used) for (const node of [net.from[e]!, net.to[e]!]) degree.set(node, (degree.get(node) ?? 0) + 1);
  const ends = new Map<number, Map<number, number>>();
  const end = (station: number, node: number) => { const own = ends.get(station) ?? new Map<number, number>(); ends.set(station, own); own.set(node, (own.get(node) ?? 0) + 1); };
  for (const { from, to, way } of ways) { end(from, net.begin(way[0]!)); end(to, net.end(way.at(-1)!)); }

  // --- Points close together become one ---
  const CELL = 20_000;
  const spots: Point[] = [];
  const near = new Map<string, number[]>();
  const spotOf = new Map<number, number>();
  const cell = (x: number, y: number): [number, number] => [Math.floor(x / CELL), Math.floor(y / CELL)];
  const close = (x: number, y: number): number | undefined => {
    const [cx, cy] = cell(x, y);
    let [best, least]: [number | undefined, number] = [undefined, THROAT];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of near.get(`${cx + i} ${cy + j}`) ?? []) {
      const off = apart(x, y, ...spots[s]!);
      if (off < least) [best, least] = [s, off];
    }
    return best;
  };
  const place = (node: number): number => {
    const [x, y] = [net.nodeX[node]!, net.nodeY[node]!];
    const known = close(x, y);
    if (known !== undefined) return known;
    spots.push([x, y]);
    const key = cell(x, y).join(" ");
    near.set(key, [...(near.get(key) ?? []), spots.length - 1]);
    return spots.length - 1;
  };
  for (const own of ends.values()) {
    const [main] = [...own].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
    const spot = spotOf.get(main) ?? place(main);
    for (const node of own.keys()) if (!spotOf.has(node)) spotOf.set(node, apart(net.nodeX[node]!, net.nodeY[node]!, ...spots[spot]!) < STATION ? spot : place(node));
  }
  for (const [node, n] of [...degree].sort((a, b) => b[1] - a[1] || a[0] - b[0])) if (n !== 2 && !spotOf.has(node)) spotOf.set(node, place(node));

  // --- Pieces between those points ---
  const pieces: { a: number; b: number; points: Point[]; long: number }[] = [];
  const between = new Map<string, number[]>();
  const known = new Map<string, number>();
  /** The piece for some stretches in a row, twice its number, plus one backwards. -1 is one too short to draw. */
  const piece = (run: number[]): number => {
    const back = run.map((d) => d ^ 1).reverse();
    const key = `${run[0]} ${run.at(-1)}`;
    const before = known.get(key);
    if (before !== undefined) return before;
    const [a, b] = [spotOf.get(net.begin(run[0]!))!, spotOf.get(net.end(run.at(-1)!))!];
    const points: Point[] = [];
    let long = 0;
    for (const d of run) {
      const e = d >> 1;
      long += net.long[e]!;
      const own: Point[] = [];
      for (let i = net.start[e]!; i < net.start[e + 1]!; i++) own.push([net.xs[i]!, net.ys[i]!]);
      if (d & 1) own.reverse();
      points.push(...own.slice(points.length ? 1 : 0));
    }
    points[0] = spots[a]!;
    points[points.length - 1] = spots[b]!;
    let id = -1;
    if (a !== b || long > THROAT * 8) {
      const pair = [a, b].sort((x, y) => x - y).join(" ");
      const same = between.get(pair) ?? [];
      const twin = same.find((i) => alike(pieces[i]!.points, points));
      if (twin !== undefined) id = twin * 2 + (a === b ? 0 : pieces[twin]!.a === a ? 0 : 1);
      else { pieces.push({ a, b, points, long }); between.set(pair, [...same, pieces.length - 1]); id = (pieces.length - 1) * 2; }
    }
    known.set(key, id);
    known.set(`${back[0]} ${back.at(-1)}`, id < 0 ? -1 : id ^ 1);
    return id;
  };
  let out = ways.map(({ way }) => {
    const own: number[] = [];
    let run: number[] = [];
    way.forEach((d, i) => {
      run.push(d);
      if (i < way.length - 1 && !spotOf.has(net.end(d))) return;
      const id = piece(run);
      // There and straight back is a train that only changed tracks.
      if (id >= 0) { if (own.at(-1) === (id ^ 1)) own.pop(); else own.push(id); }
      run = [];
    });
    return own;
  });

  // --- Pieces that every train takes together become one ---
  const start = (d: number) => (d & 1 ? pieces[d >> 1]!.b : pieces[d >> 1]!.a);
  const stop = (d: number) => start(d ^ 1);
  const meets = new Map<number, Set<number>>();
  const fixed = new Set<number>();
  for (const own of out) if (own.length) {
    fixed.add(start(own[0]!)).add(stop(own.at(-1)!));
    for (const d of own) for (const [spot, away] of [[start(d), d], [stop(d), d ^ 1]] as const) meets.set(spot, (meets.get(spot) ?? new Set()).add(away));
  }
  const through = (spot: number) => !fixed.has(spot) && meets.get(spot)!.size === 2;
  const joined: Point[][] = [];
  const made = new Map<string, number>();
  out = out.map((own) => {
    const next: number[] = [];
    let run: number[] = [];
    own.forEach((d, i) => {
      run.push(d);
      if (i < own.length - 1 && through(stop(d))) return;
      const key = run.join(" ");
      let id = made.get(key);
      if (id === undefined) {
        id = joined.length * 2;
        joined.push(simplify(run.flatMap((r, n) => { const p = pieces[r >> 1]!.points; return (r & 1 ? [...p].reverse() : p).slice(n ? 1 : 0); }), tolerance));
        made.set(key, id);
        made.set(run.map((r) => r ^ 1).reverse().join(" "), id + 1);
      }
      next.push(id);
      run = [];
    });
    return next;
  });
  return { pieces: joined, ways: out };
}

/** Whether two lines run side by side all the way. */
function alike(a: Point[], b: Point[]): boolean {
  const every = (p: Point[], q: Point[]) => [0.15, 0.3, 0.5, 0.7, 0.85].every((t) => off(p[Math.floor(t * (p.length - 1))]!, q) < TWIN);
  return every(a, b) && every(b, a);
}
const off = (p: Point, line: Point[]) => { let least = Infinity; for (let i = 1; i < line.length; i++) least = Math.min(least, aside(p, line[i - 1]!, line[i]!)); return least; };

/** Metres from a point to a straight stretch. */
function aside([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const c = Math.cos((y / 1e6) * (Math.PI / 180));
  const [ux, uy, vx, vy] = [(bx - ax) * c, by - ay, (x - ax) * c, y - ay];
  const t = Math.max(0, Math.min(1, (ux * vx + uy * vy) / (ux * ux + uy * uy || 1)));
  return Math.hypot(vx - t * ux, vy - t * uy) * 0.11132;
}

/** Fewer points, none of the dropped ones further than this from the line that is left. */
export function simplify(points: Point[], tolerance: number): Point[] {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const todo: [number, number][] = [[0, points.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    let [far, at] = [tolerance, -1];
    for (let i = a + 1; i < b; i++) { const d = aside(points[i]!, points[a]!, points[b]!); if (d > far) [far, at] = [d, i]; }
    if (at < 0) continue;
    keep[at] = 1;
    todo.push([a, at], [at, b]);
  }
  return points.filter((_, i) => keep[i]);
}
