// Turns the flight data into the files the Flights side downloads. Anything wrong with that data leaves
// the Flights side out of the build, and the hotels as they were.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { named } from "../../shared/airports.ts";
import { CHAINS } from "../../shared/chains.ts";
import type { Hotel, Region } from "../../shared/data.ts";
import { weekly, type AirportsFile, type FlightsFile } from "../../shared/flights.ts";
import { km } from "../../shared/geo.ts";
import type { AirportSpot, AirportSpots, FlightRow, NearFile, RoutesFile } from "../../shared/packed.ts";
import { fold } from "../../shared/text.ts";

/** 40 miles, in kilometres: how far from its airport a hotel still counts. */
const NEAR = 64.4;
/** The part of them the airport's city must have to be the place opened. Paris has 39% of those near its airports, Newark 2%. */
const SHARE = 0.3;
/** Below this many usual flights a week, a share of them says nothing. */
const FEW = 20;

type Names = Record<string, [name: string, iata: string, ...also: string[]]>;

export function packFlights({ weeks, routes }: FlightsFile, { airports }: AirportsFile, names: Names, hotels: Hotel[], regions: Region[], hotelRegions: Map<string, string[]>): Map<string, string> {
  const known = new Map(airports.map((a) => [a[0], a]));
  const shown = routes.flatMap(([from, to, airline, counts, quiet]) => {
    const n = weekly(weeks, counts, quiet);
    return n && names[airline] && known.has(from) && known.has(to) ? [{ from, to, airline, n, quiet }] : [];
  });
  shown.sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
  const codes = [...new Set(shown.flatMap((r) => [r.from, r.to]))].sort();
  const airlines = [...new Set(shown.map((r) => r.airline))].sort();
  const [atCode, atAirline] = [new Map(codes.map((c, i) => [c, i])), new Map(airlines.map((c, i) => [c, i]))];
  // Routes are sorted, so within a row the destinations go up, and the steps between them pack smaller.
  const from = codes.map(() => new Map<number, FlightRow>());
  const before = new Map<FlightRow, number>();
  const tracked = new Map<string, number>();
  for (const r of shown) {
    const rows = from[atCode.get(r.from)!]!;
    const airline = atAirline.get(r.airline)!;
    const row = rows.get(airline) ?? [airline];
    const to = atCode.get(r.to)!;
    row.push(to - (before.get(row) ?? 0), r.n, r.quiet);
    before.set(row, to);
    rows.set(airline, row);
    tracked.set(r.from, (tracked.get(r.from) ?? 0) + r.n);
  }
  const last = weeks.at(-1)!;
  const end = new Date(Date.parse(last.from) + 6 * 86_400_000).toISOString().slice(0, 10);
  const routesFile: RoutesFile = {
    license: "ODbL-1.0, https://opendatacommons.org/licenses/odbl/1-0/",
    source: "Contains information from adsb.lol, which is made available under the ODbL. More at https://github.com/ethanasm/pinpoints/blob/main/NOTICE.md",
    week: [last.from, end, last.days],
    codes,
    airlines: airlines.map((code) => [code, ...names[code]!]),
    routes: from.map((rows) => [...rows.values()]),
  };

  const spots: AirportSpots = {
    license: "CC BY 4.0, https://creativecommons.org/licenses/by/4.0/",
    source: "WhatFliesWhere, https://whatflieswhere.com/data. Shortened, with some names changed.",
    airports: airports.filter(([code, , , , , , usual]) => atCode.has(code) || usual >= 7).map(([code, town, , country, lat, lon, usual]): AirportSpot => {
      const { city, label } = named(code, town);
      return [code, city, label, country, Math.round(lat * 1000) / 1000, Math.round(lon * 1000) / 1000, usual < FEW ? -1 : Math.min(100, Math.round((100 * (tracked.get(code) ?? 0)) / usual))];
    }),
  };

  // By latitude, so that each airport looks only at the hotels in its band.
  const sorted = [...hotels].sort((a, b) => a.lat - b.lat);
  const lats = sorted.map((h) => h.lat);
  const first = (lat: number) => { let [low, high] = [0, lats.length]; while (low < high) { const mid = (low + high) >> 1; if (lats[mid]! < lat) low = mid + 1; else high = mid; } return low; };
  const region = new Map(regions.map((r) => [r.id, r]));
  /** Every hotel in a place, near an airport or not. */
  const size = new Map<string, number>();
  for (const ids of hotelRegions.values()) for (const id of ids) size.set(id, (size.get(id) ?? 0) + 1);
  const near: NearFile = {};
  for (const [code, city, , , lat, lon] of spots.airports) {
    if (!atCode.has(code)) continue;
    const counts = CHAINS.map(() => 0);
    const places = new Map<string, number>();
    const inPlace = new Set<string>();
    for (let i = first(lat - 0.6); i < sorted.length && lats[i]! < lat + 0.6; i++) {
      const hotel = sorted[i]!;
      if (km({ lat, lon }, hotel) > NEAR) continue;
      counts[CHAINS.findIndex((c) => c.id === hotel.chain)]!++;
      for (const id of hotelRegions.get(hotel.id) ?? []) {
        places.set(id, (places.get(id) ?? 0) + 1);
        inPlace.add(`${id} ${hotel.chain}`);
      }
    }
    if (!counts.some(Boolean)) continue;
    const called = fold(city.split(/[(,]/)[0]!);
    // The place is opened only when it has a fair part of these hotels and some of every chain.
    // Otherwise the area around the airport is, so that a count never leads to an empty list.
    // New York is a city and a state, and the smaller is the one meant.
    const total = counts.reduce((a, b) => a + b, 0);
    const [place] = [...places.keys()].filter((id) => {
      const r = region.get(id);
      return r && [r.name, ...r.alias].some((n) => fold(n) === called) && places.get(id)! >= SHARE * total && CHAINS.every((c, i) => !counts[i] || inPlace.has(`${id} ${c.id}`));
    }).sort((a, b) => size.get(a)! - size.get(b)!);
    near[code] = [...counts, ...(place ? [place] : [])];
  }
  return new Map([["routes.json", JSON.stringify(routesFile)], ["airports.json", JSON.stringify(spots)], ["near.json", JSON.stringify(near)]]);
}

/** The packed files from the committed data, and a folder name that changes when they do. Null when there are none to show. */
export function packCommittedFlights(folder = join(import.meta.dirname, "../../data")): { version: string; files: Map<string, string> } | null {
  const read = <T>(name: string) => JSON.parse(readFileSync(join(folder, name), "utf8")) as T;
  if (!existsSync(join(folder, "flights.json"))) return null;
  try {
    const files = packFlights(
      read<FlightsFile>("flights.json"),
      read<AirportsFile>("airports.json"),
      read<{ airlines: Names }>("airlines.json").airlines,
      read<{ hotels: Hotel[] }>("hotels.json").hotels,
      read<{ regions: Region[] }>("regions.json").regions,
      new Map(read<{ hotels: [string, ...string[]][] }>("hotel-regions.json").hotels.map(([id, ...ids]) => [id, ids])),
    );
    const hash = createHash("sha256");
    for (const [name, body] of files) hash.update(name).update(body);
    return { version: `flights-${hash.digest("hex").slice(0, 10)}`, files };
  } catch (error) {
    console.warn(`::warning::Built without flights: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}
