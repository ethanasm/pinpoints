import { expect, test } from "vitest";
import { lights } from "./lights.ts";

test("hotels close together are one light in the middle of them, and the biggest is drawn last", () => {
  const list = lights([{ lat: 43.61, lon: 11.21 }, { lat: 43.79, lon: 11.39 }, { lat: 43.7, lon: 11.3 }, { lat: -33.9, lon: 151.2 }]);
  expect(list).toEqual([1512, -339, 1, 113, 437, 3]);
});

test("no hotels, no lights", () => expect(lights([])).toEqual([]));

test("every hotel is in exactly one light", () => {
  const hotels = Array.from({ length: 200 }, (_, i) => ({ lat: -60 + i * 0.61, lon: -179 + i * 1.79 }));
  const list = lights(hotels);
  expect(list.length % 3).toBe(0);
  expect(list.filter((_, i) => i % 3 === 2).reduce((a, b) => a + b, 0)).toBe(200);
});
