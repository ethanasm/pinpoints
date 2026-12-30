import { expect, test } from "vitest";
import type { Dot, Scene } from "../../../web/src/side/scene.ts";
import { frame, runsOff } from "./frame.ts";

const dot = (id: string, lat: number, lon: number, main = false): Dot => ({ place: { id, label: id, city: id, lat, lon }, weight: 0.5, main });
const scene = (...dots: Dot[]): Scene => ({ key: "", routes: [], dots });
const LOOK = { curved: true, closest: 7 };
const SFO = dot("SFO", 37.6, -122.4, true);

test("one place isn't looked at from nearer than the closest", () => {
  const { center, zoom } = frame(scene(SFO), 320, 260, LOOK)!;
  expect(zoom).toBe(7);
  expect(center[0]).toBeCloseTo(-122.4);
  expect(center[1]).toBeCloseTo(37.6);
});

test("two places both fit, whichever side is tighter", () => {
  const { center, zoom } = frame(scene(SFO, dot("JFK", 40.6, -73.8, true)), 320, 260, LOOK)!;
  expect(center[0]).toBeCloseTo(-98.1);
  expect((48.6 / 360) * 512 * 2 ** zoom).toBeCloseTo(320);
});

test("a flight over the date line is shown the short way", () => {
  const { center } = frame(scene(SFO, dot("NRT", 35.8, 140.4, true)), 320, 260, LOOK)!;
  expect(center[0]).toBeCloseTo((-122.4 + 140.4 - 360) / 2);
});

test("a curved route fits too, not just its ends", () => {
  const [a, b] = [SFO, dot("LHR", 51.5, -0.5, true)];
  const flat = frame({ ...scene(a, b), routes: [[a.place, b.place]] }, 320, 260, { ...LOOK, curved: false })!;
  const curved = frame({ ...scene(a, b), routes: [[a.place, b.place]] }, 320, 260, LOOK)!;
  expect(curved.center[1]).toBeGreaterThan(flat.center[1] + 3);
});

test("a network over the whole world shows the part around home", () => {
  const near = Array.from({ length: 20 }, (_, i) => dot(`n${i}`, 30 + (i % 5), -120 + i));
  const { center, zoom } = frame(scene(SFO, ...near, dot("SIN", 1.4, 104), dot("LHR", 51.5, -0.5), dot("SYD", -33.9, 151.2)), 320, 260, LOOK)!;
  expect(zoom).toBeGreaterThan(1.4);
  expect(center[0]).toBeLessThan(-80);
});

test("nothing to show is no place to look", () => expect(frame(scene(), 320, 260, LOOK)).toBeNull());

test("a name runs off the map only near its right edge", () => {
  const width = 390;
  const at = frame(scene(SFO, dot("HND", 35.5, 139.8, true)), width - 68, 260, LOOK)!;
  expect(runsOff(at, SFO.place, "San Francisco", 14, width)).toBe(true);
  expect(runsOff(at, { lon: 139.8 }, "Tokyo Haneda", 14, width)).toBe(false);
  // A short enough name fits beside the same dot.
  expect(runsOff(at, SFO.place, "S", 14, width)).toBe(false);
  // One off the map to the right already isn't pulled back.
  expect(runsOff(at, { lon: -100 }, "Dallas", 12.5, width)).toBe(false);
});
