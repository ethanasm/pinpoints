// Small sums about positions.
interface Point {
  lat: number;
  lon: number;
}

/** [west, south, east, north] around the points. East passes 180 when that is the short way round (Fiji). */
export function boundsOf(points: Point[]): [number, number, number, number] | null {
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

/** Kilometres between two points, close enough for sorting neighbours. */
export function km(a: Point, b: Point): number {
  const east = (((a.lon - b.lon + 540) % 360) - 180) * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(a.lat - b.lat, east) * 111.2;
}
