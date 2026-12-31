import { expect, test } from "vitest";
import type { Tracks } from "../side/tracks.ts";
import type { Station, Town, Trip } from "./net.ts";
import { playFor, rideOf, rideWords, ridden, spotAt } from "./ride.ts";

const station = (town: string, lon: number, lat: number, ahead = 0, name = ""): Station => ({ id: `${town}.${name}`, town: { id: town, name: town } as Town, name, label: `${town} ${name}`.trim(), lat, lon, ahead, near: [] });
const [a, b, c] = [station("Aston", 0, 0), station("Bree", 2, 0), station("Cole", 2, 2, 60)];
/** A to B in an hour, ten minutes there, then two hours to C. The whole line starts an hour before A. */
const trip = { line: { stops: [station("Before", -1, 0), a, b, c], arrives: [0, 60, 125, 255], leaves: [0, 65, 135, 255] }, i: 1, j: 3, leaves: 600 } as unknown as Trip;
/** From A to B by way of a bend. */
const tracks = { path: (x: Station, y: Station) => (x === a ? [[0, 0], [0, 1], [2, 1], [2, 0]] : [[x.lon, x.lat], [y.lon, y.lat]]) } as unknown as Tracks;
const ride = rideOf(trip, tracks);

test("a trip is timed from where it is got on", () => {
  expect([ride.arrives, ride.leaves, ride.minutes]).toEqual([[0, 60, 190], [0, 70, 190], 190]);
});

test("the train follows the track, not the straight line", () => {
  expect(spotAt(ride, 0)).toEqual({ stop: 0, part: 0, point: [0, 0] });
  const half = spotAt(ride, 30);
  expect([half.stop, half.part, half.point[1]]).toEqual([0, 0.5, 1]);
  expect(half.point[0]).toBeCloseTo(1, 5);
  expect(spotAt(rideOf(trip), 30).point).toEqual([1, 0]);
});

test("it waits at a stop until it leaves, and stays at the last", () => {
  for (const t of [60, 65, 70]) expect(spotAt(ride, t)).toEqual({ stop: 1, part: 0, point: [2, 0] });
  expect(spotAt(ride, 130)).toEqual({ stop: 1, part: 0.5, point: [2, 1] });
  for (const t of [190, 500]) expect(spotAt(ride, t)).toEqual({ stop: 2, part: 0, point: [2, 2] });
});

test("what is behind it ends where it is", () => {
  expect(ridden(ride, spotAt(ride, 0))).toEqual([]);
  expect(ridden(ride, spotAt(ride, 130))).toEqual([[[0, 0], [0, 1], [2, 1], [2, 0]], [[2, 0], [2, 1]]]);
  expect(ridden(ride, spotAt(ride, 190))).toHaveLength(2);
});

test("it says where the train is, by the clock there", () => {
  const say = (t: number) => Object.values(rideWords(ride, spotAt(ride, t), t));
  expect(say(0)).toEqual(["At Aston", "10:00 AM"]);
  expect(say(30.6)).toEqual(["Aston to Bree", "10:30 AM"]);
  expect(say(65)).toEqual(["At Bree", "11:05 AM"]);
  expect(say(190)).toEqual(["Arrived in Cole", "2:10 PM"]);
});

test("two stations of one town are told apart", () => {
  const x = station("Paris", 0, 0, 0, "Nord");
  const y = { ...station("Paris", 1, 0, 0, "Est"), town: x.town };
  const r = rideOf({ line: { stops: [x, y], arrives: [0, 20], leaves: [0, 20] }, i: 0, j: 1, leaves: 0 } as unknown as Trip);
  expect(rideWords(r, spotAt(r, 5), 5).where).toBe("Paris Nord to Paris Est");
});

test("a trip plays calmly, however short or long", () => {
  expect([2, 20, 90].map((n) => playFor({ ...ride, stops: Array(n).fill(a) }))).toEqual([24, 36, 75]);
});
