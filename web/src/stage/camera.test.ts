import { expect, test } from "vitest";
import { globeAround, viewOf, zoomOfGlobe } from "./camera.ts";

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const RAD = Math.PI / 180;
/** Where a point lands on the screen, with the middle of the view in the middle of the open part. */
function at([lon, lat]: [number, number], view: ReturnType<typeof viewOf>, size: { width: number; height: number }, cover = NONE): [number, number] {
  const world = 512 * 2 ** view.zoom;
  const down = (l: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (l * RAD) / 2)) / (2 * Math.PI);
  return [(cover.left + size.width - cover.right) / 2 + ((lon - view.center[0]) / 360) * world, (cover.top + size.height - cover.bottom) / 2 + (down(lat) - down(view.center[1])) * world];
}

test("a place fills the open part of the map, clear of what covers it", () => {
  const size = { width: 1440, height: 900 };
  const cover = { top: 0, right: 0, bottom: 0, left: 416 };
  const view = viewOf([10, 42, 12, 44.5], size, cover, { top: 60, right: 64, bottom: 90, left: 56 }, 13);
  const [west, north] = at([10, 44.5], view, size, cover);
  const [east, south] = at([12, 42], view, size, cover);
  expect(north).toBeCloseTo(60, 1);
  expect(south).toBeCloseTo(810, 1);
  expect(west).toBeGreaterThan(416 + 56);
  expect(east).toBeLessThan(1440 - 64);
  // Lopsided room doesn't leave it lopsided in what is left.
  expect((west + east) / 2).toBeCloseTo((416 + 56 + 1440 - 64) / 2, 1);
});

test("one hotel isn't shown from closer than asked, and the world has a view too", () => {
  const size = { width: 390, height: 844 };
  expect(viewOf([11, 43, 11, 43], size, NONE, { all: 30 }, 13)).toEqual({ center: [11, expect.closeTo(43, 6)], zoom: 13 });
  const world = viewOf([-180, -90, 180, 90], size, NONE, {}, 13);
  expect(world.zoom).toBe(0);
  expect(world.center[1]).toBeCloseTo(0, 6);
});

test("a map with hardly any room left still has a view", () => {
  const view = viewOf([10, 42, 12, 44.5], { width: 320, height: 300 }, { top: 78, right: 0, bottom: 260, left: 0 }, { all: 34 }, 13);
  expect(Number.isFinite(view.zoom) && Number.isFinite(view.center[0]) && Number.isFinite(view.center[1])).toBe(true);
});

test("a place across the date line is shown in one piece", () => {
  expect(viewOf([177, -19, 181, -16], { width: 800, height: 800 }, NONE, {}, 13).center[0]).toBe(179);
});

test("the globe is as wide on the screen as it was asked to be", () => {
  const height = 900;
  for (const look of [180, 280, 468]) {
    const zoom = zoomOfGlobe(look, 33, height);
    const radius = (512 * 2 ** zoom) / (2 * Math.PI) / Math.cos(33 * RAD);
    const far = 1.5 * height + radius;
    // The edge of a ball, seen from outside it.
    expect((1.5 * height * radius) / Math.sqrt(far * far - radius * radius)).toBeCloseTo(look, 4);
  }
});

test("places far apart are all on the near side of the globe and in the open, whatever their number", () => {
  const SFO: [number, number] = [-122.4, 37.6], BOS: [number, number] = [-71, 42.4], CDG: [number, number] = [2.5, 49], HND: [number, number] = [139.8, 35.5], SYD: [number, number] = [151.2, -33.9], LAX: [number, number] = [-118.4, 33.9], SIN: [number, number] = [104, 1.4], JFK: [number, number] = [-73.8, 40.6], HKG: [number, number] = [113.9, 22.3];
  for (const [points, size] of [[[SFO, CDG], [984, 900]], [[SFO, HND], [984, 900]], [[SFO, BOS, HND], [592, 768]], [[SFO, SYD], [390, 420]], [[SFO, LAX, SIN], [1040, 960]], [[SFO, LAX, SIN], [390, 420]], [[JFK, BOS, HKG], [1040, 960]], [[JFK, BOS, HKG], [820, 590]]] as const) {
    const half = { width: size[0] / 2 - 80, height: size[1] / 2 - 80 };
    const { lon, lat, look } = globeAround(points as unknown as [number, number][], half, size[1], 600);
    expect(look).toBeGreaterThan(size[0] > 900 ? 300 : 90);
    const eye = 1.5 * size[1], radius = (look * look + look * Math.hypot(look, eye)) / eye;
    const turn = (x: number, y: number) => [Math.cos(y * RAD) * Math.cos(x * RAD), Math.cos(y * RAD) * Math.sin(x * RAD), Math.sin(y * RAD)];
    const middle = turn(lon, lat);
    for (const [x, y] of points) {
      const near = turn(x, y).reduce((sum, v, i) => sum + v * middle[i]!, 0);
      // Nearer than the edge that someone at that height can see.
      expect(near).toBeGreaterThan(radius / (radius + eye));
      const off = (Math.sqrt(1 - near * near) * radius * eye) / (eye + radius * (1 - near));
      expect(off).toBeLessThanOrEqual(Math.hypot(half.width, half.height));
    }
  }
});

test("three places around the whole world don't make the globe tiny: the first and the last are shown", () => {
  const [DXB, IAH, DPS] = [[55.4, 25.3], [-95.3, 30], [115.2, -8.7]] as [number, number][];
  const half = { width: 440, height: 400 };
  const view = globeAround([DXB!, IAH!, DPS!], half, 960, 600);
  expect(view).toEqual(globeAround([DXB!, DPS!], half, 960, 600));
  expect(view.look).toBeGreaterThan(300);
});
