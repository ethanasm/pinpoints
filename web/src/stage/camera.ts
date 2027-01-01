// Where to stand to see something, given what floats over the map. Pure.
import type { Box } from "../../../shared/geo.ts";

/** How much of each edge of the map is under something, in pixels. */
export interface Cover { top: number; right: number; bottom: number; left: number }
export interface View { center: [lon: number, lat: number]; zoom: number }

const RAD = Math.PI / 180;
/** Past this the flat sums run away to infinity. */
const TOP = 84;
const down = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (Math.max(-TOP, Math.min(TOP, lat)) * RAD) / 2)) / (2 * Math.PI);
const latAt = (y: number) => (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2) / RAD;

/** The nearest view that has the whole box in the open part of the map, `room` pixels from its edges. */
export function viewOf([west, south, east, north]: Box, size: { width: number; height: number }, cover: Cover, room: Partial<Cover> & { all?: number }, closest: number): View {
  const { all = 0, top = all, right = all, bottom = all, left = all } = room;
  const across = Math.max(40, size.width - cover.left - cover.right - left - right);
  const tall = Math.max(40, size.height - cover.top - cover.bottom - top - bottom);
  const [x, y] = [(east - west) / 360, down(south) - down(north)];
  const zoom = Math.max(0, Math.min(closest, Math.log2(Math.min(across / Math.max(x, 1e-9), tall / Math.max(y, 1e-9)) / 512)));
  // The room can be lopsided, and then the middle of what's shown isn't the middle of the open part.
  const world = 512 * 2 ** zoom;
  return { center: [(west + east) / 2 + (((right - left) / 2) * 360) / world, latAt((down(south) + down(north)) / 2 + (bottom - top) / 2 / world)], zoom };
}

/** The other way round: how many pixels from its middle to its edge the globe looks at this zoom. */
export function lookOfGlobe(zoom: number, lat: number, height: number): number {
  const far = 1.5 * height;
  const radius = (512 * 2 ** zoom) / (2 * Math.PI * Math.cos(lat * RAD));
  return (far * radius) / Math.sqrt(far * far + 2 * far * radius);
}

/** The zoom at which the globe looks this many pixels from its middle to its edge, seen from above this latitude on a map this high. */
export function zoomOfGlobe(look: number, lat: number, height: number): number {
  // MapLibre looks from one and a half times the map's height above the ground, and from there the edge of a globe hides behind its bulge.
  const far = 1.5 * height;
  const radius = (look * look + look * Math.hypot(look, far)) / far;
  return Math.log2((radius * 2 * Math.PI * Math.cos(lat * RAD)) / 512);
}

/** Where to stand for all of these points to be on the near side of the globe, no further than `half` from the middle, and how large it then looks: at most `most` pixels from its middle to its edge. */
export function globeAround(points: [lon: number, lat: number][], half: { width: number; height: number }, height: number, most: number): { lon: number; lat: number; look: number } {
  const at = points.map(([lon, lat]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)] as const);
  const [x, y, z] = [0, 1, 2].map((i) => at.reduce((sum, p) => sum + p[i]!, 0)) as [number, number, number];
  const lon = Math.atan2(y, x) / RAD;
  const lat = Math.max(-75, Math.min(75, Math.atan2(z, Math.hypot(x, y)) / RAD));
  const far = 1.5 * height;
  const seen = points.map(([on, up]) => {
    const across = (on - lon) * RAD;
    return {
      right: Math.cos(up * RAD) * Math.sin(across),
      over: Math.cos(lat * RAD) * Math.sin(up * RAD) - Math.sin(lat * RAD) * Math.cos(up * RAD) * Math.cos(across),
      near: Math.sin(lat * RAD) * Math.sin(up * RAD) + Math.cos(lat * RAD) * Math.cos(up * RAD) * Math.cos(across),
    };
  });
  let look = most;
  for (; look > 60; look *= 0.95) {
    const radius = (look * look + look * Math.hypot(look, far)) / far;
    // The larger it looks, the less of it is on this side of its edge.
    if (seen.every(({ right, over, near }) => {
      const scale = (radius * far) / (far + radius * (1 - near));
      return near > radius / (radius + far) + 0.03 && Math.abs(right) * scale <= half.width && Math.abs(over) * scale <= half.height;
    })) break;
  }
  return { lon, lat, look };
}
