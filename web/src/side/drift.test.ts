import { expect, test } from "vitest";
import { lookOfGlobe, zoomOfGlobe } from "../stage/camera.ts";
import { arc, drawable } from "./arcs.ts";
import { along, headStart, period } from "./drift.ts";

const way = arc({ lat: 37.6, lon: -122.4 }, { lat: 51.5, lon: -0.5 });

test("a light goes from one end to the other, slowly", () => {
  expect(along(way, 0)).toEqual(way[0]);
  expect(along(way, 1)).toEqual(way.at(-1));
  expect(along([[0, 0], [10, 20]], 0.5)).toEqual([5, 10]);
  expect(period(way)).toBe(8000 + way.length * 300);
  expect(headStart(way)).toBeGreaterThanOrEqual(0);
  expect(headStart(way)).toBeLessThan(1);
});

test("a way over the pole is drawn in two parts, and any other in one", () => {
  expect(drawable(way)).toEqual([way]);
  const over = drawable(arc({ lat: 60, lon: 0 }, { lat: 60, lon: 179 }));
  expect(over).toHaveLength(2);
  expect(over.flat().every(([, lat]) => Math.abs(lat) < 85)).toBe(true);
});

test("the size of the globe reads back from its zoom", () => {
  for (const look of [150, 420, 900]) expect(lookOfGlobe(zoomOfGlobe(look, 40, 900), 40, 900)).toBeCloseTo(look, 3);
});
