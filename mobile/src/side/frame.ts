// Where the map looks to show a whole search. The same rules as the site's (web/src/side/map.ts). Pure.
import { arc } from "../../../web/src/side/arcs.ts";
import { distance } from "../../../web/src/side/globe.ts";
import type { Look, Scene } from "../../../web/src/side/scene.ts";

export interface Frame {
  center: [lon: number, lat: number];
  zoom: number;
}

/** As far out as it goes for a few places, and at all. */
const LEAST = 1.4;
const FARTHEST = 0.4;

const down = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
const latAt = (y: number) => (360 / Math.PI) * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - 90;

/** Everything, or when that is more than `width` by `height` points can hold, the part around the main places. */
export function frame({ dots, routes }: Scene, width: number, height: number, { curved, closest }: Pick<Look, "curved" | "closest">): Frame | null {
  if (!dots.length) return null;
  const mains = dots.filter((d) => d.main);
  const home = (mains[0] ?? dots.reduce((a, b) => (b.weight > a.weight ? b : a))).place;
  const near = [...dots].sort((a, b) => Number(!!b.main) - Number(!!a.main) || distance(home, a.place) - distance(home, b.place));
  // Longitudes east or west of home, so that home stays in the middle rather than the shortest box.
  const across = (lon: number) => home.lon + ((((lon - home.lon + 180) % 360) + 360) % 360) - 180;
  let found: Frame | null = null;
  for (const share of [1, 0.9, 0.75, 0.6]) {
    const part = near.slice(0, Math.max(mains.length || 1, Math.ceil(near.length * share)));
    const points = part.map(({ place }) => [across(place.lon), place.lat] as const);
    const inside = new Set(part.map((d) => d.place.id));
    // The curves too, except far north, where a flat map stretches without end.
    if (curved && routes.length < 60) for (const [a, b] of routes) if (inside.has(a.id) && inside.has(b.id)) points.push(...arc(a, b).map(([lon, lat]) => [across(lon), Math.min(lat, 72)] as const));
    const [xs, ys] = [points.map(([lon]) => lon / 360), points.map(([, lat]) => down(lat))];
    const [west, east, north, south] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const zoom = Math.min(closest, Math.log2(width / 512 / Math.max(east - west, 1e-9)), Math.log2(height / 512 / Math.max(south - north, 1e-9)));
    found = { center: [((west + east) / 2) * 360, latAt((north + south) / 2)], zoom: Math.max(FARTHEST, zoom) };
    if (zoom >= LEAST || near.length <= 4) break;
  }
  return found;
}

/** Whether a name written to the right of its dot would run off a map `width` points wide, with `size` the letters' height. */
export function runsOff({ center: [lon], zoom }: Frame, place: { lon: number }, name: string, size: number, width: number): boolean {
  const across = ((((place.lon - lon + 180) % 360) + 360) % 360) - 180;
  const x = width / 2 + (across / 360) * 512 * 2 ** zoom;
  // A letter is about 0.6 of its height wide, and the name starts 0.8 from the dot.
  return x < width && x + (0.8 + name.length * 0.6) * size > width;
}
