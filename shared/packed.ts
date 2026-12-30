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

// --- Flights ---
// Three files, because their terms differ. tools/site/flights.ts writes them, web/src/flights/net.ts reads them.

/** An airline's flights from one airport: its index in airlines, then for each destination the step to its index in codes from the one before, flights a week, and days since it was last seen. */
export type FlightRow = number[];

export interface RoutesFile {
  license: string;
  source: string;
  /** The first and last day of the newest week, and how many of its days the archive had. */
  week: [from: string, to: string, days: number];
  codes: string[];
  /** Code, name, two-letter code, other names. */
  airlines: string[][];
  /** For each of codes, its airlines. */
  routes: FlightRow[][];
}

/** Code, city, full name on the site, country, lat, lon, and the percent of its usual flights that were tracked, or -1 when too few to say. */
export type AirportSpot = [string, string, string, string, number, number, number];

export interface AirportSpots {
  license: string;
  source: string;
  airports: AirportSpot[];
}

/** For each airport with any: the hotels of each chain within reach, in the order of CHAINS, then the place to open on the hotel side, if there is one. */
export type NearFile = Record<string, (number | string)[]>;
