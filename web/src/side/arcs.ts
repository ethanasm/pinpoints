// The shortest way over the globe, as points a flat map can join up. Pure.
import { distance } from "./globe.ts";

interface Point { lat: number; lon: number }
const RAD = Math.PI / 180;

/** Longitude and latitude along the way. Longitudes run on past 180 rather than jump back across the map. */
export function arc(a: Point, b: Point): [number, number][] {
  const far = distance(a, b);
  const steps = Math.max(2, Math.min(48, Math.ceil(far / 250)));
  const angle = far / 6371;
  const spot = ({ lat, lon }: Point) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)] as const;
  const [p, q] = [spot(a), spot(b)];
  const out: [number, number][] = [];
  let before = a.lon;
  for (let i = 0; i <= steps; i++) {
    const [f, g] = angle < 1e-6 ? [1 - i / steps, i / steps] : [Math.sin((1 - i / steps) * angle) / Math.sin(angle), Math.sin((i / steps) * angle) / Math.sin(angle)];
    const [x, y, z] = [f * p[0] + g * q[0], f * p[1] + g * q[1], f * p[2] + g * q[2]];
    let lon = Math.atan2(y, x) / RAD;
    lon += 360 * Math.round((before - lon) / 360);
    before = lon;
    out.push([Math.round(lon * 100) / 100, Math.round((Math.atan2(z, Math.hypot(x, y)) / RAD) * 100) / 100]);
  }
  return out;
}

/** The map's own tiles end here. */
const EDGE = 85;
/** The same way without the bit by a pole that the map can't draw, where it would run along the edge instead. */
export function drawable(points: [number, number][]): [number, number][][] {
  const pieces: [number, number][][] = [[]];
  for (const point of points) {
    if (Math.abs(point[1]) < EDGE) pieces.at(-1)!.push(point);
    else if (pieces.at(-1)!.length) pieces.push([]);
  }
  return pieces.filter((piece) => piece.length > 1);
}
