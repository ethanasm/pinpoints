// The shape of the files in data/. The weekly build writes them and the site build reads them.
import type { ChainId } from "./chains.ts";

export interface Hotel {
  /** `chain:code`, where code is the chain's own code for the hotel. Never reused. */
  id: string;
  chain: ChainId;
  brand: string;
  name: string;
  street: string;
  city: string;
  region: string;
  /** ISO 3166-1 alpha-2, upper case. */
  country: string;
  lat: number;
  lon: number;
  web: string;
  /** The last day a source listed this hotel, YYYY-MM-DD. */
  seen: string;
  /** Where the record came from. */
  src: "atp" | "overture" | "hand";
  /** True when the pin is near the hotel rather than on it. */
  approx?: boolean;
}

export const chainOf = (id: string) => id.slice(0, id.indexOf(":")) as ChainId;

export type RegionKind = "country" | "region" | "county" | "city" | "area" | "travel";

/** A place that can be searched. Only places with at least one hotel are kept. */
export interface Region {
  /** A readable slug, used in the site's address. */
  id: string;
  name: string;
  /** "Tuscany, Italy" for Florence. Empty for a country. */
  where: string;
  kind: RegionKind;
  /** Other names people type: the local name, old names. */
  alias: string[];
  /** The start of the source's own id, which keeps `id` with the same place from week to week. */
  key: string;
  /** Population when the source has one, for ranking matches. */
  pop: number;
}
