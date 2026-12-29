// The files the site downloads. tools/site/pack.ts writes them from data/, web/src/data.ts reads
// them. Rows are arrays because the keys would be most of the download.
import type { RegionKind } from "./data.ts";
import type { Box } from "./geo.ts";

export const KINDS: RegionKind[] = ["country", "region", "county", "city", "area", "travel"];

/** id, name, where, index in KINDS, other names, population, hotels, indexes of its shards. */
export type PlaceRow = [string, string, string, number, string[], number, number, number[]];

export interface PlacesFile {
  /** When the data was built, YYYY-MM-DD. */
  built: string;
  shards: string[];
  /** The box around each shard's hotels. */
  boxes: Box[];
  places: PlaceRow[];
}

/** id, index in brands, name, street, area, lat, lon, website, last confirmed, approximate, indexes of its places. */
export type HotelRow = [string, number, string, string, string, number, number, string, string, 0 | 1, number[]];

/** The hotels of one country, or of one state of a big one. */
export interface ShardFile {
  brands: string[];
  hotels: HotelRow[];
}
