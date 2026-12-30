import { expect, test } from "vitest";
import type { Place, Scene } from "./scene.ts";
import { drawn, Tracks } from "./tracks.ts";

const place = (id: string, lon: number, lat: number): Place => ({ id, label: id, city: id, lat, lon });
const [a, b, c, d] = [place("a", 0, 0), place("b", 1, 0), place("c", 2, 0), place("d", 3, 3)];
// From a to b by way of a bend, and from b to c. The last is written from c.
const tracks = new Tracks({ license: "", source: "", grid: 100_000, lines: [[0, 0, 5, 1, 5, -1], [20, 0, -10, 0]], ways: [[0, 1, 0], [0, 2, 0, 3], [1, 2, 3]] }, [a, b, c, d]);

test("track that several trains share is drawn once, and lights up for each of them", () => {
  const fast = { id: "line:fast", name: "Fast" };
  const lines = drawn({ routes: [[a, b], [b, c], [a, c, [fast]]] }, false, tracks);
  expect(lines).toEqual([
    { points: [[0, 0], [0.5, 0.1], [1, 0]], on: ["a", "b", "c", "line:fast"] },
    { points: [[2, 0], [1, 0]], on: ["b", "c", "a", "line:fast"] },
  ]);
});

test("a train that doesn't stop adds its own track, but never a straight line", () => {
  const routes: Scene["routes"] = [[a, b], [b, c]];
  expect(drawn({ routes, fast: [[a, c], [a, d]] }, false, new Tracks({ license: "", source: "", grid: 100_000, lines: [[0, 0, 10, 0], [10, 0, 10, 0], [0, 0, 10, -5, 10, 5]], ways: [[0, 1, 0], [0, 2, 4], [1, 2, 2]] }, [a, b, c, d])).map((l) => l.points)).toEqual([[[0, 0], [1, 0]], [[1, 0], [2, 0]], [[0, 0], [1, -0.5], [2, 0]]]);
  expect(drawn({ routes, fast: [[a, c]] }, false)).toHaveLength(2);
});

test("the way from one stop to another can be followed, either way", () => {
  expect(tracks.path(a, c)).toEqual([[0, 0], [0.5, 0.1], [1, 0], [2, 0]]);
  expect(tracks.path(c, a)).toEqual([[2, 0], [1, 0], [0.5, 0.1], [0, 0]]);
  expect(tracks.path(a, d)).toEqual([[0, 0], [3, 3]]);
});

test("without a track a line is straight, and none is drawn before it is known", () => {
  expect(drawn({ routes: [[a, d]] }, false, tracks)).toEqual([{ points: [[0, 0], [3, 3]], on: ["a", "d"] }]);
  expect(drawn({ routes: [[a, b]] }, false)).toEqual([{ points: [[0, 0], [1, 0]], on: ["a", "b"] }]);
  expect(drawn({ routes: [[a, b]] }, false, "loading")).toEqual([]);
  expect(drawn({ routes: [[a, d]] }, true)[0]!.points.length).toBeGreaterThan(2);
});
