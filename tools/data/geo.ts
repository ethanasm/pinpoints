// The spatial half of the region index: which Overture divisions each hotel is in.
import type { DuckDBConnection } from "@duckdb/node-api";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Hotel } from "../../shared/data.ts";
import { fold } from "../../shared/text.ts";
import { CACHE } from "./fetch.ts";
import { files, hasTable, rows } from "./overture.ts";

export interface Division {
  id: string;
  subtype: string;
  name: string;
  en: string | null;
  country: string;
  region: string | null;
  population: number | null;
  /** Ids from the country down to this division. */
  path: string[];
}

export interface Hit {
  hotel: string;
  division: string;
  /** "land" is inside the coastline, "sea" is the waters off it, "mail" is the city in the address. */
  how: "land" | "sea" | "mail";
}

/** Anywhere with the name of a city in a hotel's address, folded. */
export interface Town {
  city: string;
  country: string;
  lat: number;
  lon: number;
}

// Overture's own codes for places without one country. The rest of them (disputed borders and
// islands) leave the address to say.
const ISO: Record<string, string> = { XW: "PS", XG: "PS", XE: "BQ", XS: "BQ" };
export const iso = (code: string): string | undefined => ISO[code] ?? (code.startsWith("X") && code !== "XK" ? undefined : code);

/** How far from a city's centre its name still counts in a hotel's address. */
const MAIL_KM = 40;

export async function locate(c: DuckDBConnection, release: string, hotels: Hotel[]): Promise<{ hits: Hit[]; divisions: Division[]; countries: Map<string, string>; towns: Town[] }> {
  const points = join(CACHE, "points.json");
  writeFileSync(points, hotels.map((h) => JSON.stringify({ id: h.id, lat: h.lat, lon: h.lon, country: h.country, city: fold(h.city) })).join("\n"));
  await c.run(`create or replace table hotels as select *, st_point(lon, lat) p from read_json('${points}', columns = {id: 'varchar', lat: 'double', lon: 'double', country: 'varchar', city: 'varchar'})`);

  if (!(await hasTable(c, "divisions")))
    await c.run(`create table divisions as
      select id, subtype, names.primary as name, names.common['en'] en, country, region, population, st_y(geometry) lat, st_x(geometry) lon,
        list_transform(hierarchies[1], lambda x: x.division_id) path
      from read_parquet(${await files(release, "theme=divisions/type=division")})
      where names.primary is not null and subtype not in ('microhood')`);

  // The hotels are the small side, so DuckDB indexes them and streams the 4.6 GB of outlines past.
  if (!(await hasTable(c, "inside")) || (await rows(c, "select 1 from hotels h where not exists (select 1 from checked k where k.id = h.id and k.lat = h.lat and k.lon = h.lon) limit 1")).length)
    await c.run(`create or replace table inside as
      select h.id hotel, a.division_id division, case when bool_or(a.class = 'land') then 'land' else 'sea' end how
      from read_parquet(${await files(release, "theme=divisions/type=division_area")}) a join hotels h on st_contains(a.geometry, h.p)
      where a.subtype <> 'microhood' group by all;
      create or replace table checked as select id, lat, lon from hotels`);

  // The outline a hotel is in says which country, better than its address: some Hong Kong and
  // Taiwan hotels give CN. A territory goes before the country it belongs to.
  await c.run(`create or replace table countries as
    select i.hotel id, coalesce(any_value(d.country) filter (d.subtype = 'dependency'), any_value(d.country) filter (d.subtype = 'country')) country
    from inside i join divisions d on d.id = i.division where i.how = 'land' and d.subtype in ('country', 'dependency') group by 1`);

  // Fold names the way fold() does, near enough for a join on city names.
  await c.run(`create or replace macro folded(t) as trim(regexp_replace(lower(strip_accents(regexp_replace(t, '[''’‘ʻʼ\`.]', '', 'g'))), '[^\\p{L}\\p{N}]+', ' ', 'g'));
    create or replace table mail as
    with cities as (
      select id, country, lat, lon, population, unnest(list_distinct([folded(name), folded(coalesce(en, name))])) city
      from divisions where subtype = 'locality')
    select h.id hotel, arg_max(c.id, coalesce(c.population, 0) - 111 * sqrt(power(c.lat - h.lat, 2) + power((c.lon - h.lon) * cos(radians(h.lat)), 2))) division
    from hotels h left join countries k on k.id = h.id join cities c on c.country = coalesce(k.country, h.country) and c.city = h.city
      and abs(c.lat - h.lat) < ${MAIL_KM / 111} and abs(c.lon - h.lon) * cos(radians(h.lat)) < ${MAIL_KM / 111}
    where h.city <> '' group by h.id`);

  const towns = await rows<Town>(c, `select distinct h.city, d.country, d.lat, d.lon from hotels h
    join (select country, lat, lon, unnest(list_distinct([folded(name), folded(coalesce(en, name))])) city from divisions) d on d.city = h.city and d.country = h.country where h.city <> ''`);
  const hits = await rows<Hit>(c, `select hotel, division, how from inside semi join hotels on hotels.id = inside.hotel
    union all select hotel, division, 'mail' how from mail where not exists (select 1 from inside i where i.hotel = mail.hotel and i.division = mail.division)
    order by all`);
  // Private codes first: when Bonaire and Saba share BQ, the last one is what the code alone means.
  const divisions = await rows<Omit<Division, "population"> & { population: number | string | null }>(c, `with used as (select division id from inside union select division from mail)
    select id, subtype, name, en, country, region, population, path from divisions
    where id in (select id from used) or id in (select unnest(path) from divisions where id in (select id from used)) or subtype in ('country', 'dependency') order by country like 'X%' desc, country, id`);
  const countries = new Map((await rows<{ id: string; country: string }>(c, "select id, country from countries where country is not null")).flatMap((r) => { const code = iso(r.country); return code ? [[r.id, code] as const] : []; }));
  return { hits, countries, towns, divisions: divisions.map((d) => ({ ...d, population: d.population === null ? null : Number(d.population), country: iso(d.country) ?? d.country })) };
}
