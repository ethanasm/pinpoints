// Small sums about positions.
/** [west, south, east, north]. East passes 180 when the box crosses the date line. */
export type Box = [number, number, number, number];

export interface Point {
  lat: number;
  lon: number;
}

/** The smallest box around the points, the short way round the world (Fiji). */
export function boundsOf(points: Point[]): Box | null {
  if (!points.length) return null;
  const lons = points.map((p) => p.lon).sort((a, b) => a - b);
  let west = lons[0]!;
  let east = lons.at(-1)!;
  let gap = 360 - (east - west);
  for (let i = 1; i < lons.length; i++) {
    const between = lons[i]! - lons[i - 1]!;
    if (between > gap) [gap, west, east] = [between, lons[i]!, lons[i - 1]! + 360];
  }
  let south = 90;
  let north = -90;
  for (const { lat } of points) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [west, south, east, north];
}

/** A box reaching `reach` kilometres each way from a point. */
export function boxAround({ lat, lon }: Point, reach: number): Box {
  const up = reach / 111.2;
  const across = up / Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  return [lon - across, lat - up, lon + across, lat + up].map((v) => Number(v.toFixed(5))) as Box;
}

/** Kilometres between two points, close enough for sorting neighbours. */
export function km(a: Point, b: Point): number {
  const east = (((a.lon - b.lon + 540) % 360) - 180) * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(a.lat - b.lat, east) * 111.2;
}

/** Degrees east from one longitude to another, 0 to 360. */
const eastward = (from: number, to: number) => (((to - from) % 360) + 360) % 360;

export const holds = ([west, south, east, north]: Box, { lat, lon }: Point) => lat >= south && lat <= north && eastward(west, lon) <= east - west;
export const overlap = (a: Box, b: Box) => a[1] <= b[3] && b[1] <= a[3] && (eastward(a[0], b[0]) <= a[2] - a[0] || eastward(b[0], a[0]) <= b[2] - b[0]);

/** The id of a searched part of the map, "@west,south,east,north", which is all there is to know about it. */
export function areaId([west, south, east, north]: Box): string {
  const start = eastward(-180, west) - 180;
  return `@${[start, south, start + Math.min(360, east - west), north].map((v) => Number(v.toFixed(5))).join()}`;
}
export function areaBox(id: string): Box | null {
  if (!/^@-?[\d.]+(,-?[\d.]+){3}$/.test(id)) return null;
  const box = id.slice(1).split(",").map(Number) as Box;
  const [west, south, east, north] = box;
  return Math.abs(west) <= 180 && west < east && east - west <= 360 && south >= -90 && south < north && north <= 90 ? box : null;
}

/** Everything up to `reach` kilometres from a point, such as an airport. */
export interface Ring extends Point {
  reach: number;
  /** The airport in the middle, if it is one. */
  code: string;
}

/** How far from its airport a hotel still counts: 40 miles. And from its station: one. */
export const NEAR_AIRPORT = 64.4;
export const NEAR_STATION = 1.61;
/** The widest that an address can ask for. */
const WIDEST_RING = 100;

/** The id of what is around a point, "near:DEN,39.862,-104.673,64.4", which is all there is to know about it. */
export const ringId = ({ lat, lon, reach, code }: Ring): string => `near:${[...(code ? [code] : []), lat, lon, reach].join()}`;
export function ringOf(id: string): Ring | null {
  const [, code = "", ...numbers] = /^near:(?:([A-Z]{3}),)?(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/.exec(id) ?? [];
  const [lat, lon, reach] = numbers.map(Number);
  return lat !== undefined && lon !== undefined && reach !== undefined && Math.abs(lat) < 90 && Math.abs(lon) <= 180 && reach > 0 && reach <= WIDEST_RING ? { lat, lon, reach, code } : null;
}
/** The one test of what is near, for the counts and for the lists that they open. */
export const within = (ring: Point & { reach: number }, point: Point) => km(ring, point) <= ring.reach;
