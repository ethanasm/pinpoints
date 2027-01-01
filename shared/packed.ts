// The files the site downloads. tools/site/pack.ts writes them from data/, web/src/data.ts reads
// them. Rows are arrays because the keys would be most of the download.
import type { RegionKind } from "./data.ts";
import type { Alliance } from "./flights.ts";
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
// Three files, because their terms differ, and one that only filters need. tools/site/flights.ts writes them, web/src/flights/net.ts reads them.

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

/** For each airport with any: the hotels of each chain within reach, in the order of CHAINS. Until 2027 it could end in the place to open for them. */
export type NearFile = Record<string, (number | string)[]>;

/** What filters need besides, which no page asks for yet. Older copies of the data have none. */
export interface FiltersFile {
  license: string;
  source: string;
  /** Minutes in the air, in the order of `routes` in routes.json: for each of its codes, each airline, each destination. 0 when that isn't known. */
  minutes: number[][][];
  alliances: Partial<Record<Alliance, string[]>>;
}

// --- Trains ---
// One file per source, on that source's terms, and one for the towns. tools/site/trains.ts writes them, web/src/trains/net.ts reads them.

/** Its name inside its town, or "" when that says nothing more, lat, lon, minutes ahead of UTC, and the hotels of each chain within a mile, in the order of CHAINS, if there are any. */
export type StopRow = [name: string, lat: number, lon: number, ahead: number, near?: number[]];

/** Id ("" when it is townId() of the name), name, state or region, country code, other names, stations, and the bigger city it is the nearest station to, if it is known for that. */
export type TownRow = [id: string, name: string, where: string, country: string, alias: string[], stops: StopRow[], nearest?: string];

export interface TownsFile {
  license: string;
  source: string;
  /** Files left out because they are too old, and their countries. */
  old?: [file: string, country: string][];
  towns: TownRow[];
}

/**
 * Trains with the same stops and times between them. Stops are the steps between their numbers, counted through every town's stations.
 * Times are the minutes to the second stop, the wait there, the minutes to the third, and so on. `leaves` in a run is in UTC. `use` is as in shared/trains.ts.
 */
export type LineRow = [railway: string, kind: string, stops: number[], times: number[], runs: [leaves: number, days: number, number: string][], use: string, parts?: string[]];

export interface LinesFile {
  id: string;
  source: string;
  license: string;
  country: string;
  week: string;
  read: string;
  asOf?: string;
  trains: LineRow[];
}
