// Finds the way a train takes along the tracks from one stop to the next. Pure.

/** Railway lines, all their points in one list, in millionths of a degree. */
export interface Rails {
  /** Longitude and latitude, in turn. */
  xy: Int32Array;
  /** How many points each line has. */
  lens: number[];
  /** What to multiply each line's length by, so that trains keep off sidings and freight lines. At least 0.85. */
  costs: number[];
}

export interface Spot { lat: number; lon: number }

/** Metres in a millionth of a degree north. */
const M = 0.11132;
/** How far from a station its tracks can be, in metres. Some stations are put at the street, or in the middle of town. */
const REACH = 2000;
/** Tracks this near all count as the station's. */
const BESIDE = 250;
/** Each track another train has used counts as this much of its length, so that trains share one track of several. */
const SHARED = 0.93;
/** The same for track that the railway's own trains have used. LNER's go to London by way of Peterborough even when they don't stop there. */
const OWN = 0.82;
/** Track away from where the railway says its train goes counts as this much longer. */
const ASTRAY = 3;
/** A train can't turn sharper than this, as a cosine. */
const TURN = Math.cos((70 * Math.PI) / 180);

/** The tracks as a net: stretches between points where they meet, or where a station is. */
export class RailNet {
  /** Points of the stretches, one stretch after another. */
  readonly xs: Int32Array;
  readonly ys: Int32Array;
  /** Where each stretch starts in those, with one more for the end. */
  readonly start: Int32Array;
  /** The node at each end. */
  readonly from: Int32Array;
  readonly to: Int32Array;
  readonly long: Float32Array;
  readonly cost: Float32Array;
  readonly used: Uint8Array;
  /** The stretches each railway's trains have used. */
  private readonly by = new Map<string, Set<number>>();
  private readonly own: Int32Array;
  /** The stretches at each node: twice its number, plus one if it ends there. */
  private readonly at: Int32Array;
  private readonly first: Int32Array;
  /** The way it leaves and arrives, as a unit vector. */
  private readonly heads: Float32Array;
  /** The nodes of each station, and how far each is from it. */
  readonly gates: { node: number; off: number }[][];
  readonly nodeX: number[] = [];
  readonly nodeY: number[] = [];
  private readonly best: Float32Array;
  private readonly prev: Int32Array;
  private readonly seen: Int32Array;
  private round = 0;

  constructor(rails: Rails, stations: Spot[]) {
    const { xy, lens, costs } = rails;
    const n = xy.length / 2;
    // Where two lines share a point they meet.
    const size = 1 << Math.ceil(Math.log2(n * 2 + 16));
    const keys = new Float64Array(size).fill(-1);
    const node = new Int32Array(size).fill(-1);
    const twice = new Uint8Array(size);
    const slot = (x: number, y: number) => {
      const key = (x + 180e6) * 18e7 % 9007199254740881 + (y + 90e6);
      let i = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0 & (size - 1);
      while (keys[i] !== -1 && keys[i] !== key) i = (i + 1) & (size - 1);
      keys[i] = key;
      return i;
    };
    for (let line = 0, p = 0; line < lens.length; line++) for (let i = 0; i < lens[line]!; i++, p++) {
      const s = slot(xy[p * 2]!, xy[p * 2 + 1]!);
      twice[s] = twice[s] || i === 0 || i === lens[line]! - 1 ? 2 : 1;
    }

    const cuts = this.nearest(rails, stations);
    const [xs, ys, start, from, to, cost]: [number[], number[], number[], number[], number[], number[]] = [[], [], [], [], [], []];
    const gates: { node: number; off: number }[][] = stations.map(() => []);
    const fresh = (x: number, y: number) => { this.nodeX.push(x); this.nodeY.push(y); return this.nodeX.length - 1; };
    for (let line = 0, p = 0; line < lens.length; p += lens[line]!, line++) {
      const own = cuts.get(line);
      let open = -1;
      for (let i = 0; i < lens[line]!; i++) {
        const [x, y] = [xy[(p + i) * 2]!, xy[(p + i) * 2 + 1]!];
        const s = slot(x, y);
        const here: { x: number; y: number; node: number }[] = [{ x, y, node: twice[s] === 2 ? (node[s] = node[s]! >= 0 ? node[s]! : fresh(x, y)) : -1 }];
        for (const cut of own?.get(i) ?? []) {
          const id = fresh(cut.x, cut.y);
          for (const { station, off } of cut.stations) gates[station]!.push({ node: id, off });
          here.push({ x: cut.x, y: cut.y, node: id });
        }
        for (const point of here) {
          xs.push(point.x); ys.push(point.y);
          if (point.node < 0) continue;
          if (open >= 0) { to.push(point.node); start.push(xs.length); xs.push(point.x); ys.push(point.y); }
          else start.push(xs.length - 1);
          from.push(point.node); cost.push(costs[line]!);
          open = point.node;
        }
      }
      // The last point opened a stretch that goes nowhere.
      from.pop(); cost.pop(); start.pop(); xs.pop(); ys.pop();
    }
    start.push(xs.length);
    this.xs = Int32Array.from(xs); this.ys = Int32Array.from(ys);
    this.start = Int32Array.from(start); this.from = Int32Array.from(from); this.to = Int32Array.from(to);
    this.gates = gates;
    const count = from.length;
    this.long = new Float32Array(count); this.cost = new Float32Array(count); this.used = new Uint8Array(count); this.own = new Int32Array(count);
    this.heads = new Float32Array(count * 4);
    this.first = new Int32Array(this.nodeX.length + 1);
    for (let e = 0; e < count; e++) {
      let sum = 0;
      const [a, b] = [this.start[e]!, this.start[e + 1]! - 1];
      for (let i = a + 1; i <= b; i++) sum += apart(this.xs[i - 1]!, this.ys[i - 1]!, this.xs[i]!, this.ys[i]!);
      this.long[e] = sum; this.cost[e] = sum * cost[e]!;
      this.heads.set([...toward(this.xs[a]!, this.ys[a]!, this.xs[a + 1]!, this.ys[a + 1]!), ...toward(this.xs[b]!, this.ys[b]!, this.xs[b - 1]!, this.ys[b - 1]!)], e * 4);
      this.first[from[e]! + 1]!++; this.first[to[e]! + 1]!++;
    }
    for (let i = 1; i < this.first.length; i++) this.first[i]! += this.first[i - 1]!;
    this.at = new Int32Array(count * 2);
    const next = this.first.slice();
    for (let e = 0; e < count; e++) { this.at[next[from[e]!]!++] = e * 2; this.at[next[to[e]!]!++] = e * 2 + 1; }
    this.best = new Float32Array(count * 2); this.prev = new Int32Array(count * 2); this.seen = new Int32Array(count * 2);
  }

  /** The nearest point to each station on every line around it, by line and the point it comes after. */
  private nearest({ xy, lens }: Rails, stations: Spot[]) {
    const CELL = 40_000;
    const cells = new Map<number, number[]>();
    const cell = (cx: number, cy: number) => cx * 100_000 + cy;
    stations.forEach((s, i) => {
      const [x, y] = [s.lon * 1e6, s.lat * 1e6];
      const [dx, dy] = [REACH / M / Math.cos((s.lat * Math.PI) / 180), REACH / M];
      for (let cx = Math.floor((x - dx) / CELL); cx <= Math.floor((x + dx) / CELL); cx++) for (let cy = Math.floor((y - dy) / CELL); cy <= Math.floor((y + dy) / CELL); cy++) {
        const own = cells.get(cell(cx, cy));
        if (own) own.push(i); else cells.set(cell(cx, cy), [i]);
      }
    });
    const found: { line: number; after: number; t: number; x: number; y: number; off: number }[][] = stations.map(() => []);
    for (let line = 0, p = 0; line < lens.length; p += lens[line]!, line++) {
      const own = new Map<number, (typeof found)[number][number]>();
      for (let i = 0; i < lens[line]! - 1; i++) {
        const [ax, ay, bx, by] = [xy[(p + i) * 2]!, xy[(p + i) * 2 + 1]!, xy[(p + i) * 2 + 2]!, xy[(p + i) * 2 + 3]!];
        for (let cx = Math.floor(Math.min(ax, bx) / CELL); cx <= Math.floor(Math.max(ax, bx) / CELL); cx++) for (let cy = Math.floor(Math.min(ay, by) / CELL); cy <= Math.floor(Math.max(ay, by) / CELL); cy++) for (const s of cells.get(cell(cx, cy)) ?? []) {
          const [sx, sy] = [stations[s]!.lon * 1e6, stations[s]!.lat * 1e6];
          const c = Math.cos((stations[s]!.lat * Math.PI) / 180);
          const [ux, uy, vx, vy] = [(bx - ax) * c, by - ay, (sx - ax) * c, sy - ay];
          const t = Math.max(0, Math.min(1, (ux * vx + uy * vy) / (ux * ux + uy * uy || 1)));
          const off = Math.hypot(vx - t * ux, vy - t * uy) * M;
          if (off < REACH && off < (own.get(s)?.off ?? Infinity)) own.set(s, { line, after: i, t, x: Math.round(ax + t * (bx - ax)), y: Math.round(ay + t * (by - ay)), off });
        }
      }
      for (const [s, hit] of own) found[s]!.push(hit);
    }
    const cuts = new Map<number, Map<number, { x: number; y: number; t: number; stations: { station: number; off: number }[] }[]>>();
    found.forEach((hits, station) => {
      const least = Math.min(...hits.map((h) => h.off));
      for (const h of hits) if (h.off <= Math.max(BESIDE, least * 1.5)) {
        const line = cuts.get(h.line) ?? new Map();
        cuts.set(h.line, line);
        line.set(h.after, [...(line.get(h.after) ?? []), { x: h.x, y: h.y, t: h.t, stations: [{ station, off: h.off }] }].sort((a, b) => a.t - b.t));
      }
    });
    return cuts;
  }

  /** The stretches from one station to another, each as twice its number, plus one when it goes backwards. `along` is where the railway says the train goes. */
  way(a: number, b: number, railways: string[] = [], turns = false, along?: Spot[]): number[] | null {
    const goal = new Map<number, number>();
    for (const { node, off } of this.gates[b]!) goal.set(node, Math.min(off * 2, goal.get(node) ?? Infinity));
    if (!goal.size || !this.gates[a]!.length) return null;
    const { x: gx, y: gy } = middle(this.gates[b]!.map(({ node }) => ({ x: this.nodeX[node]!, y: this.nodeY[node]! })));
    const slack = Math.max(...this.gates[b]!.map(({ node }) => apart(this.nodeX[node]!, this.nodeY[node]!, gx, gy)));
    const left = (node: number) => Math.max(0, apart(this.nodeX[node]!, this.nodeY[node]!, gx, gy) - slack) * OWN * 0.85 * 0.99;
    const heap = new Heap();
    const round = ++this.round;
    for (const railway of railways) for (const e of this.by.get(railway) ?? []) this.own[e] = round;
    const reach = (d: number, cost: number, before: number) => {
      if (this.seen[d] === round && this.best[d]! <= cost) return;
      this.seen[d] = round; this.best[d] = cost; this.prev[d] = before;
      heap.push(cost + left(this.end(d)), d);
    };
    const beside = along && besides(along);
    const astray = new Map<number, number>();
    const stray = (e: number) => {
      let factor = astray.get(e);
      if (factor === undefined) {
        const [first, last] = [this.start[e]!, this.start[e + 1]!];
        let off = 0;
        for (let i = first; i < last; i++) if (!beside!(this.xs[i]!, this.ys[i]!)) off++;
        astray.set(e, (factor = 1 + ((ASTRAY - 1) * off) / (last - first)));
      }
      return factor;
    };
    const price = (d: number) => { const e = d >> 1; return this.cost[e]! * (this.own[e] === round ? OWN : this.used[e] ? SHARED : 1) * (beside ? stray(e) : 1); };
    for (const { node, off } of this.gates[a]!) for (const d of this.leaving(node)) reach(d, off * 2 + price(d), -1);
    let [least, last] = [Infinity, -1];
    while (heap.size) {
      const { key, value: d } = heap.pop();
      if (key >= least) break;
      const cost = this.best[d]!;
      if (key > cost + left(this.end(d)) + 1) continue;
      const node = this.end(d);
      const extra = goal.get(node);
      if (extra !== undefined && cost + extra < least) [least, last] = [cost + extra, d];
      const [hx, hy] = this.head(d ^ 1);
      for (const next of this.leaving(node)) {
        if (next === (d ^ 1)) continue;
        const [x, y] = this.head(next);
        // Both point away from the node, so straight on is the opposite of where it came from.
        if (!turns && this.long[d >> 1]! > 1 && this.long[next >> 1]! > 1 && -(hx * x + hy * y) < TURN) continue;
        reach(next, cost + price(next), d);
      }
    }
    if (last < 0) return null;
    const out: number[] = [];
    for (let d = last; d >= 0; d = this.prev[d]!) out.push(d);
    return out.reverse();
  }
  /** The same, with sharp turns where there is no other way, or one that is much longer. `far` is metres as the crow flies. */
  route(a: number, b: number, far: number, railways: string[] = [], along?: Spot[]): number[] | null {
    const way = this.way(a, b, railways, false, along);
    if (way && this.length(way) < far * 1.8 + 2000) return way;
    const turning = this.way(a, b, railways, true, along);
    return turning && (!way || this.length(turning) < this.length(way) * 0.75) ? turning : way;
  }
  /** Metres. */
  length = (way: number[]) => way.reduce((n, d) => n + this.long[d >> 1]!, 0);
  /** Remembers that a train goes this way, so that others share it. */
  use(way: number[], railways: string[] = []): void {
    for (const d of way) this.used[d >> 1] = 1;
    for (const railway of railways) {
      const own = this.by.get(railway) ?? new Set();
      this.by.set(railway, own);
      for (const d of way) own.add(d >> 1);
    }
  }

  end = (d: number) => (d & 1 ? this.from[d >> 1]! : this.to[d >> 1]!);
  begin = (d: number) => (d & 1 ? this.to[d >> 1]! : this.from[d >> 1]!);
  private *leaving(node: number) { for (let i = this.first[node]!; i < this.first[node + 1]!; i++) yield this.at[i]!; }
  private head = (d: number): [number, number] => [this.heads[(d >> 1) * 4 + (d & 1) * 2]!, this.heads[(d >> 1) * 4 + (d & 1) * 2 + 1]!];
}

/** Whether a point is within some 600 to 1,200 metres of a path. */
function besides(path: Spot[]): (x: number, y: number) => boolean {
  const CELL = 600 / M;
  const c = Math.cos((path[0]!.lat * Math.PI) / 180);
  const cells = new Set<number>();
  const cell = (x: number, y: number) => Math.floor((x * c) / CELL) * 100_000 + Math.floor(y / CELL);
  for (let i = 1; i < path.length; i++) {
    const [ax, ay, bx, by] = [path[i - 1]!.lon * 1e6, path[i - 1]!.lat * 1e6, path[i]!.lon * 1e6, path[i]!.lat * 1e6];
    const steps = Math.ceil(apart(ax, ay, bx, by) / 300) || 1;
    for (let s = 0; s <= steps; s++) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) cells.add(cell(ax + ((bx - ax) * s) / steps + (dx * CELL) / c, ay + ((by - ay) * s) / steps + dy * CELL));
  }
  return (x, y) => cells.has(cell(x, y));
}

/** Metres between two points. */
export function apart(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot((bx - ax) * Math.cos(((ay + by) / 2e6) * (Math.PI / 180)), by - ay) * M;
}
const middle = (points: { x: number; y: number }[]) => ({ x: points.reduce((n, p) => n + p.x, 0) / points.length, y: points.reduce((n, p) => n + p.y, 0) / points.length });
function toward(ax: number, ay: number, bx: number, by: number): [number, number] {
  const [x, y] = [(bx - ax) * Math.cos((ay / 1e6) * (Math.PI / 180)), by - ay];
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
}

class Heap {
  private keys: number[] = [];
  private values: number[] = [];
  get size() { return this.keys.length; }
  push(key: number, value: number): void {
    const { keys, values } = this;
    let i = keys.length;
    keys.push(key); values.push(value);
    while (i) { const up = (i - 1) >> 1; if (keys[up]! <= key) break; keys[i] = keys[up]!; values[i] = values[up]!; i = up; }
    keys[i] = key; values[i] = value;
  }
  pop(): { key: number; value: number } {
    const { keys, values } = this;
    const out = { key: keys[0]!, value: values[0]! };
    const [key, value] = [keys.pop()!, values.pop()!];
    const n = keys.length;
    if (!n) return out;
    let i = 0;
    for (;;) {
      let down = 2 * i + 1;
      if (down >= n) break;
      if (down + 1 < n && keys[down + 1]! < keys[down]!) down++;
      if (keys[down]! >= key) break;
      keys[i] = keys[down]!; values[i] = values[down]!; i = down;
    }
    keys[i] = key; values[i] = value;
    return out;
  }
}
