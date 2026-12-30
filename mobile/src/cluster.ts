// Which pins share a numbered one, the same way the site does it. Pure, so it can be tested without a map.
import Supercluster from "supercluster";
import { CHAINS, type ChainId } from "../../shared/chains.ts";
import { boundsOf, type Box } from "../../shared/geo.ts";
import type { Hotel } from "../../web/src/data.ts";

export const MAX_ZOOM = 18;
/** Pins closer than this many points become one numbered pin. */
const RADIUS = 40;
/** A numbered pin with this many hotels or fewer opens as a list. A bigger one zooms in. */
const LISTABLE = 8;

export type Mix = Partial<Record<ChainId, number>>;

export interface Pin {
  key: string;
  lat: number;
  lon: number;
  count: number;
  hotel?: Hotel;
  /** How many hotels of each chain are under a numbered pin. */
  mix?: Mix;
  cluster?: number;
}

/** Pins only change when this does, so the map can move without redrawing them. */
export const levelOf = (zoom: number) => Math.floor(zoom + 0.3);

export class Pins {
  private index = new Supercluster<{ hotel: Hotel }, Mix>({
    radius: RADIUS, extent: 512, maxZoom: MAX_ZOOM + 2,
    map: ({ hotel }) => ({ [hotel.chain]: 1 }),
    reduce: (sum, more) => {
      for (const { id } of CHAINS) if (more[id]) sum[id] = (sum[id] ?? 0) + more[id];
    },
  });

  constructor(hotels: Hotel[]) {
    this.index.load(hotels.map((hotel) => ({ type: "Feature", properties: { hotel }, geometry: { type: "Point", coordinates: [hotel.lon, hotel.lat] } })));
  }

  /** The pins in view, and a little around it so that they are there before the map is. */
  in([west, south, east, north]: Box, level: number): Pin[] {
    const [dx, dy] = [(east - west) * 0.15, (north - south) * 0.15];
    const pins = new Map<string, Pin>();
    for (const feature of this.index.getClusters([west - dx, Math.max(-85, south - dy), east + dx, Math.min(85, north + dy)], level)) {
      const [lon, lat] = feature.geometry.coordinates as [number, number];
      const p = feature.properties;
      const pin: Pin = "cluster_id" in p ? { key: `c${p.cluster_id}`, lat, lon, count: p.point_count, mix: p, cluster: p.cluster_id } : { key: p.hotel.id, lat, lon, count: 1, hotel: p.hotel };
      pins.set(pin.key, pin);
    }
    return [...pins.values()];
  }

  hotels(pin: Pin): Hotel[] {
    return pin.hotel ? [pin.hotel] : this.index.getLeaves(pin.cluster!, Infinity).map((leaf) => leaf.properties.hotel);
  }

  /** What a tap on a numbered pin does: a short list, or a closer look. */
  open(pin: Pin): { list: Hotel[] } | { box: Box; zoom: number } {
    const inside = this.hotels(pin);
    // The zoom at which it comes apart. Hotels in one building never do.
    const apart = this.index.getClusterExpansionZoom(pin.cluster!);
    if (pin.count <= LISTABLE || apart > MAX_ZOOM) return { list: inside.sort((a, b) => a.name.localeCompare(b.name)) };
    return { box: boundsOf(inside)!, zoom: apart };
  }

  /** The zoom at which the hotel has a pin of its own, stopping while its neighbourhood is still in view. */
  alone(hotel: Hotel, from: number): number {
    const e = 0.0001;
    let zoom = from;
    while (zoom < 13 && !this.index.getClusters([hotel.lon - e, hotel.lat - e, hotel.lon + e, hotel.lat + e], levelOf(zoom)).some((f) => (f.properties as { hotel?: Hotel }).hotel === hotel)) zoom = Math.floor(zoom) + 1;
    return zoom;
  }
}
