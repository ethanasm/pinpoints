import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { km } from "../../shared/geo.ts";
import { backwards, stretchesOf, trackFinder, type TracksFile } from "../../shared/tracks.ts";
import { cut } from "./paths.ts";
import { RailNet, type Rails } from "./rails.ts";
import { simplify, weave } from "./weave.ts";

/** Lines of [longitude, latitude] near the equator, where a thousandth of a degree is 111 metres both ways. */
const rails = (...lines: [number, number][][]): Rails => ({ xy: Int32Array.from(lines.flat(2), (n) => Math.round(n * 1e6)), lens: lines.map((l) => l.length), costs: lines.map(() => 1) });
const at = (lon: number, lat: number) => ({ lat, lon });
const kms = (net: RailNet, way: number[] | null) => Math.round(net.length(way!) / 1000);

it("follows the track, and joins lines where they share a point", () => {
  const net = new RailNet(rails([[0, 0], [0, 0.1], [0.05, 0.1]], [[0.05, 0.1], [0.1, 0.1], [0.1, 0]]), [at(0.0005, 0.01), at(0.1, 0.0101), at(5, 5)]);
  expect(kms(net, net.way(0, 1))).toBe(31);
  expect(net.way(1, 0)).toEqual(backwards(net.way(0, 1)!));
  // Nowhere near a railway.
  expect(net.way(0, 2)).toBeNull();
});

it("doesn't turn back at a junction, unless there is no other way", () => {
  // From the west to the south, where the branch leaves towards the east. A loop further on turns round gently.
  const branch: [number, number][] = [[0.1, 0], [0.12, -0.001], [0.14, -0.01], [0.14, -0.05]];
  const spots = [at(0.01, 0), at(0.09, -0.05)];
  const y: [number, number][][] = [[[0, 0], [0.1, 0], [0.2, 0]], [[0.1, 0], [0.08, -0.004], [0.09, -0.02], [0.09, -0.06]]];
  const net = new RailNet(rails(...y), spots);
  expect(net.way(0, 1)).toBeNull();
  expect(kms(net, net.route(0, 1, 10_000))).toBe(18);
  expect(kms(new RailNet(rails(y[0]!, branch), [at(0.01, 0), at(0.14, -0.04)]), new RailNet(rails(y[0]!, branch), [at(0.01, 0), at(0.14, -0.04)]).way(0, 1))).toBe(18);
});

it("keeps a railway's fast trains on the track its slow ones use", () => {
  // Two ways from end to end, the upper one a little longer.
  const net = new RailNet(rails([[0, 0], [0.1, 0.03], [0.2, 0.031], [0.3, 0]], [[0, 0], [0.1, -0.02], [0.2, -0.02], [0.3, 0]]), [at(0, 0), at(0.3, 0), at(0.15, 0.0305)]);
  const low = net.way(0, 1)!;
  const [first, second] = [net.way(0, 2, ["LNER"])!, net.way(2, 1, ["LNER"])!];
  net.use(first, ["LNER"]); net.use(second, ["LNER"]);
  expect(net.length(net.way(0, 1, ["LNER"])!)).toBeGreaterThan(net.length(low));
});

it("keeps to where the railway says its train goes, even if that is longer", () => {
  const net = new RailNet(rails([[0, 0], [0.1, 0.05], [0.2, 0.05], [0.3, 0]], [[0, 0], [0.1, -0.001], [0.2, -0.001], [0.3, 0]]), [at(0, 0), at(0.3, 0)]);
  const [low, high] = [net.way(0, 1)!, net.way(0, 1, [], false, [at(0, 0), at(0.1, 0.0501), at(0.2, 0.0501), at(0.3, 0)])!];
  net.use(low);
  expect(net.length(high)).toBeGreaterThan(net.length(low));
});

it("cuts a train's path at its stops, also where it passes a place twice", () => {
  const path = [at(0, 0), at(1, 0), at(2, 0), at(1, 0.001), at(1, 1)];
  expect(cut(path, [at(0, 0), at(2, 0), at(1, 0), at(1, 1)])).toEqual([path.slice(0, 3), path.slice(2, 4), path.slice(3)]);
});

it("draws track that trains share once, and two tracks side by side as one", () => {
  // A main line of two tracks 30 metres apart, and a branch off it half way.
  const net = new RailNet(rails([[0, 0], [0.1, 0], [0.2, 0]], [[0, 0], [0.001, 0.0003], [0.0999, 0.0003], [0.1, 0]], [[0.1, 0], [0.12, 0.002], [0.15, 0.03]]), [at(0, 0), at(0.2, 0), at(0.15, 0.03), at(0.05, 0.0003)]);
  const ways = ([[0, 3], [3, 1], [0, 1], [0, 2]] as const).map(([from, to]) => { const way = net.way(from, to)!; net.use(way); return { from, to, way }; });
  const woven = weave(net, ways, 50);
  // To the stop, on to the junction, and two ends.
  expect(woven.pieces.length).toBe(4);
  const [ab, bc, ac, ad] = woven.ways as [number[], number[], number[], number[]];
  expect(ac).toEqual([...ab, ...bc]);
  expect(ad.slice(0, 2)).toEqual(ac.slice(0, 2));
  // Each piece starts where the one before it stops.
  const ends = (d: number) => { const p = woven.pieces[d >> 1]!; return d & 1 ? [p.at(-1), p[0]] : [p[0], p.at(-1)]; };
  for (const way of woven.ways) for (let i = 1; i < way.length; i++) expect(ends(way[i]!)[0]).toEqual(ends(way[i - 1]!)[1]);
});

it("leaves out points that hardly matter", () => {
  expect(simplify([[0, 0], [1000, 100], [2000, 0], [3000, 9000]], 50)).toEqual([[0, 0], [2000, 0], [3000, 9000]]);
});

it("finds stations that moved a little, and trains the other way", () => {
  const find = trackFinder({ stations: [[50, 5], [50.5, 5], [50.004, 5]], ways: [[0, 1, 4, 7]] });
  expect(find(at(5, 50.001), at(5, 50.5))).toEqual([4, 7]);
  expect(find(at(5, 50.5), at(5, 50))).toEqual([6, 5]);
  // The nearest is one with no way there, and its neighbour has it.
  expect(find(at(5, 50.004), at(5, 50.5))).toEqual([4, 7]);
  expect(find(at(5, 50), at(5, 51))).toBeUndefined();
  expect(stretchesOf([[3, 1, 2], [2, 1], [1, 1]])).toEqual([[1, 2], [1, 3]]);
});

it("the committed tracks lead from station to station", () => {
  const { stations, lines, ways, grid } = JSON.parse(readFileSync(join(import.meta.dirname, "../../data/tracks.json"), "utf8")) as TracksFile;
  const ends = lines.map((steps) => { let [x, y] = [0, 0]; const all = []; for (let i = 0; i < steps.length; i += 2) all.push({ lon: ((x += steps[i]!) * grid) / 1e6, lat: ((y += steps[i + 1]!) * grid) / 1e6 }); return [all[0]!, all.at(-1)!] as const; });
  const tip = (d: number, last: boolean) => ends[d >> 1]![(d & 1) === (last ? 1 : 0) ? 0 : 1]!;
  let far = 0;
  for (const [a, b, ...way] of ways) {
    if (!way.length) continue;
    const spot = (i: number) => ({ lat: stations[i]![0], lon: stations[i]![1] });
    if (km(spot(a!), tip(way[0]!, false)) > 2.5 || km(spot(b!), tip(way.at(-1)!, true)) > 2.5) far++;
    for (let i = 1; i < way.length; i++) if (km(tip(way[i - 1]!, true), tip(way[i]!, false)) > 1.7) far++;
  }
  expect(far).toBe(0);
  expect(ways.filter((w) => w.length === 2).length).toBeLessThan(ways.length / 50);
});
