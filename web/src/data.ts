// Loading the packed data. See shared/packed.ts for the format.
import type { ChainId } from "../../shared/chains.ts";
import { chainOf, type RegionKind } from "../../shared/data.ts";
import { areaBox, boxAround, holds, overlap, ringOf, within, type Box, type Ring } from "../../shared/geo.ts";
import { KINDS, type PlacesFile, type ShardFile } from "../../shared/packed.ts";

declare const __DATA__: string;

export interface Place {
  id: string;
  name: string;
  where: string;
  kind: RegionKind;
  alias: string[];
  pop: number;
  count: number;
  index: number;
  shards: number[];
  /** Only on a part of the map that isn't in the data: one that was searched, or what is near an airport or a station. */
  box?: Box;
  /** Only on the second of those, which is round. */
  ring?: Ring;
}

export interface Hotel {
  id: string;
  chain: ChainId;
  brand: string;
  /** Brand names repeat between chains ("Other ..."), so filters use this. */
  brandKey: string;
  name: string;
  street: string;
  area: string;
  lat: number;
  lon: number;
  web: string;
  seen: string;
  approx: boolean;
}

/** Gets one of the packed files. The iPhone app has its own, which reads them from the phone. */
export type Get = (name: string) => Promise<unknown>;

async function fromSite(name: string): Promise<unknown> {
  const response = await fetch(`${__DATA__}/${name}`);
  if (!response.ok) throw new Error(`${response.status} for ${name}`);
  return response.json();
}

export class Data {
  private hotels = new Map<number, Hotel[]>();
  private byShard = new Map<number, Hotel[]>();
  private loading = new Map<number, Promise<void>>();
  private byId: Map<string, Place>;

  private constructor(private get: Get, readonly built: string, readonly places: Place[], private shards: string[], private boxes: Box[]) {
    this.byId = new Map(places.map((p) => [p.id, p]));
  }

  static async load(get: Get = fromSite): Promise<Data> {
    const file = (await get("places.json")) as PlacesFile;
    const places = file.places.map(([id, name, where, kind, alias, pop, count, shards], index): Place => ({ id, name, where, kind: KINDS[kind]!, alias, pop, count, index, shards }));
    return new Data(get, file.built, places, file.shards, file.boxes);
  }

  place(id: string): Place | undefined {
    const known = this.byId.get(id);
    if (known) return known;
    const ring = ringOf(id);
    const box = ring ? boxAround(ring, ring.reach) : areaBox(id);
    if (!box) return undefined;
    const blank = { id, kind: "area" as const, alias: [], pop: 0, count: 0, index: -1, shards: [], box };
    if (!ring) return { ...blank, name: "Map area", where: "" };
    const miles = Math.round(ring.reach / 1.609344);
    return { ...blank, name: ring.code ? `${ring.code} airport area` : "Station area", where: `Within ${miles} ${miles === 1 ? "mile" : "miles"}`, ring };
  }

  /** A hotel, if what it is in has been downloaded. */
  hotel(id: string): Hotel | undefined {
    for (const list of this.byShard.values()) { const found = list.find((h) => h.id === id); if (found) return found; }
    return undefined;
  }

  /** Every hotel in the place. Downloads the countries or states it covers, once each. */
  async hotelsIn(place: Place): Promise<Hotel[]> {
    const { box, ring } = place;
    const shards = box ? this.boxes.flatMap((b, shard) => (overlap(b, box) ? [shard] : [])) : place.shards;
    await Promise.all(shards.map((shard) => this.loadShard(shard)));
    const list = box ? shards.flatMap((shard) => this.byShard.get(shard)!.filter((h) => (ring ? within(ring, h) : holds(box, h)))) : [...(this.hotels.get(place.index) ?? [])];
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }

  private loadShard(shard: number): Promise<void> {
    let promise = this.loading.get(shard);
    if (!promise) {
      promise = this.get(`${this.shards[shard]}.json`).then((body) => {
        const file = body as ShardFile;
        const all: Hotel[] = [];
        const byPlace = new Map<number, Hotel[]>();
        for (const [id, brand, name, street, area, lat, lon, web, seen, approx, places] of file.hotels) {
          const chain = chainOf(id);
          const hotel: Hotel = { id, chain, brand: file.brands[brand]!, brandKey: `${chain}/${file.brands[brand]}`, name, street, area, lat, lon, web, seen, approx: approx === 1 };
          all.push(hotel);
          for (const index of places) {
            const list = byPlace.get(index);
            if (list) list.push(hotel);
            else byPlace.set(index, [hotel]);
          }
        }
        // Only once every row was read, or trying again would list the ones before a bad row twice.
        this.byShard.set(shard, all);
        for (const [index, list] of byPlace) this.hotels.set(index, [...(this.hotels.get(index) ?? []), ...list]);
      });
      // A failed download can be tried again.
      promise.catch(() => this.loading.delete(shard));
      this.loading.set(shard, promise);
    }
    return promise;
  }
}
