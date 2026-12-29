// Overture Maps: places (for hotels the scrapes miss) and division boundaries (for regions).
// https://docs.overturemaps.org. Read straight from the public bucket, no account needed.
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { CACHE, getText } from "./fetch.ts";

const BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com";

export async function latestRelease(): Promise<string> {
  const xml = await getText(`${BUCKET}/?list-type=2&prefix=release/&delimiter=/`);
  const releases = [...xml.matchAll(/<Prefix>release\/(\d{4}-\d\d-\d\d\.\d+)\/<\/Prefix>/g)].map((m) => m[1]!).sort();
  if (!releases.length) throw new Error("No Overture release found");
  return releases.at(-1)!;
}

/** A SQL list of a type's files, for read_parquet. */
export async function files(release: string, path: string): Promise<string> {
  const keys: string[] = [];
  let next = "";
  do {
    const token: string = next ? `&continuation-token=${encodeURIComponent(next)}` : "";
    const xml = await getText(`${BUCKET}/?list-type=2&prefix=${encodeURIComponent(`release/${release}/${path}/`)}${token}`);
    keys.push(...[...xml.matchAll(/<Key>([^<']+\.parquet)<\/Key>/g)].map((m) => m[1]!));
    next = xml.match(/<NextContinuationToken>([^<]+)</)?.[1] ?? "";
  } while (next);
  if (!keys.length) throw new Error(`No files for ${path} in ${release}`);
  return `[${keys.map((key) => `'${BUCKET}/${key.replace(/=/g, "%3D")}'`).join(",")}]`;
}

export async function open(release: string): Promise<DuckDBConnection> {
  mkdirSync(CACHE, { recursive: true });
  const db = await DuckDBInstance.create(join(CACHE, `overture-${release}.duckdb`));
  const c = await db.connect();
  // Sized for a free GitHub runner: 4 cores and 16 GB.
  await c.run(`install httpfs; load httpfs; install spatial; load spatial;
    set threads = ${process.env.DUCKDB_THREADS ?? 6}; set memory_limit = '10GB'; set preserve_insertion_order = false;
    set temp_directory = '${join(CACHE, "tmp")}'; set enable_progress_bar = false; set http_timeout = 180; set http_retries = 8;`);
  return c;
}

export const rows = async <T>(c: DuckDBConnection, sql: string) => (await c.runAndReadAll(sql)).getRowObjectsJson() as T[];

export async function hasTable(c: DuckDBConnection, name: string): Promise<boolean> {
  return (await rows(c, `select 1 from duckdb_tables() where table_name = '${name}'`)).length > 0;
}

/** Lodging, plus anything linking to a chain's site, copied into a local table. */
export async function loadPlaces(c: DuckDBConnection, release: string): Promise<void> {
  if (await hasTable(c, "places")) return;
  await c.run(`create table places as
    select id, st_y(geometry) lat, st_x(geometry) lon, confidence, websites, names.primary as name, brand.names.primary as brand,
      addresses[1] as addr, taxonomy.hierarchy cat, basic_category bc, operating_status status
    from read_parquet(${await files(release, "theme=places/type=place")})
    where names.primary is not null and (
      list_has_any(taxonomy.hierarchy, ['lodging', 'accommodation', 'hotel'])
      or basic_category in ('hotel', 'accommodation', 'resort', 'lodging')
      or regexp_matches(array_to_string(websites, ' '), '(?i)(marriott|ihg)\\.com'))`);
}

export interface Place {
  id: string;
  name: string;
  brand: string | null;
  lat: number;
  lon: number;
  confidence: number;
  websites: string[];
  street: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  lodging: boolean;
  closed: boolean;
}

export async function chainPlaces(c: DuckDBConnection): Promise<Place[]> {
  return rows<Place>(c, `select id, name, brand, lat, lon, confidence, coalesce(websites, []) websites,
      addr.freeform street, addr.locality city, addr.region region, addr.country country,
      coalesce(list_has_any(cat, ['lodging', 'accommodation', 'hotel']) or bc in ('hotel', 'accommodation', 'resort', 'lodging'), false) lodging,
      coalesce(status in ('permanently_closed', 'temporarily_closed') , false) closed
    from places
    where regexp_matches(array_to_string(coalesce(websites, []), ' '), '(?i)(marriott|ihg)\\.com')
      or regexp_matches(coalesce(brand, '') || ' ' || name, '(?i)autograph collection|luxury collection|tribute portfolio|jw marriott|westin|^w |w hotels|mgm collection|citizenm|studiores')`);
}
