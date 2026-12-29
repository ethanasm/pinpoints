// Loading the packed data. See shared/packed.ts for the format.
import type { ChainId } from "../../shared/chains.ts";
import { chainOf, type RegionKind } from "../../shared/data.ts";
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

async function get<T>(name: string): Promise<T> {
  const response = await fetch(`${__DATA__}/${name}`);
  if (!response.ok) throw new Error(`${response.status} for ${name}`);
  return (await response.json()) as T;
}

export class Data {
  private hotels = new Map<number, Hotel[]>();
  private loading = new Map<number, Promise<void>>();
  private byId: Map<string, Place>;

  private constructor(readonly built: string, readonly places: Place[], private shards: string[]) {
    this.byId = new Map(places.map((p) => [p.id, p]));
  }

  static async load(): Promise<Data> {
    const file = await get<PlacesFile>("places.json");
    const places = file.places.map(([id, name, where, kind, alias, pop, count, shards], index): Place => ({ id, name, where, kind: KINDS[kind]!, alias, pop, count, index, shards }));
    return new Data(file.built, places, file.shards);
  }

  place(id: string): Place | undefined {
    return this.byId.get(id);
  }

  /** Every hotel in the place. Downloads the countries or states it covers, once each. */
  async hotelsIn(place: Place): Promise<Hotel[]> {
    await Promise.all(place.shards.map((shard) => this.loadShard(shard)));
    return [...(this.hotels.get(place.index) ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  }

  private loadShard(shard: number): Promise<void> {
    let promise = this.loading.get(shard);
    if (!promise) {
      promise = get<ShardFile>(`${this.shards[shard]}.json`).then((file) => {
        for (const [id, brand, name, street, area, lat, lon, web, seen, approx, places] of file.hotels) {
          const chain = chainOf(id);
          const hotel: Hotel = { id, chain, brand: file.brands[brand]!, brandKey: `${chain}/${file.brands[brand]}`, name, street, area, lat, lon, web, seen, approx: approx === 1 };
          for (const index of places) {
            const list = this.hotels.get(index);
            if (list) list.push(hotel);
            else this.hotels.set(index, [hotel]);
          }
        }
      });
      // A failed download can be tried again.
      promise.catch(() => this.loading.delete(shard));
      this.loading.set(shard, promise);
    }
    return promise;
  }
}
