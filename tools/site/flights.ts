// Turns the flight data into the files the Flights side downloads. Anything wrong with that data leaves
// the Flights side out of the build, and the hotels as they were.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { named } from "../../shared/airports.ts";
import { CHAINS } from "../../shared/chains.ts";
import type { Hotel } from "../../shared/data.ts";
import { minutesOf, routesShown, type AirportsFile, type Alliance, type FlightsFile } from "../../shared/flights.ts";
import { NEAR_AIRPORT, within } from "../../shared/geo.ts";
import type { AirportSpot, AirportSpots, FiltersFile, FlightRow, NearFile, RoutesFile } from "../../shared/packed.ts";

/** Below this many usual flights a week, a share of them says nothing. */
const FEW = 20;

type Names = Record<string, [name: string, iata: string, ...also: string[]]>;

export function packFlights(flights: FlightsFile, { airports }: AirportsFile, names: Names, hotels: Hotel[], alliances: Partial<Record<Alliance, string[]>> = {}): Map<string, string> {
  const known = new Map(airports.map((a) => [a[0], a]));
  const { weeks } = flights;
  const shown = routesShown(flights).filter((r) => names[r.airline] && known.has(r.from) && known.has(r.to));
  shown.sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
  const codes = [...new Set(shown.flatMap((r) => [r.from, r.to]))].sort();
  const airlines = [...new Set(shown.map((r) => r.airline))].sort();
  const [atCode, atAirline] = [new Map(codes.map((c, i) => [c, i])), new Map(airlines.map((c, i) => [c, i]))];
  // Routes are sorted, so within a row the destinations go up, and the steps between them pack smaller.
  const from = codes.map(() => new Map<number, FlightRow>());
  const took = new Map(flights.routes.concat(flights.maybe).map((row) => [`${row[0]}-${row[1]} ${row[2]}`, minutesOf(row) ?? 0]));
  const minutes = new Map<FlightRow, number[]>();
  const before = new Map<FlightRow, number>();
  const tracked = new Map<string, number>();
  for (const r of shown) {
    const rows = from[atCode.get(r.from)!]!;
    const airline = atAirline.get(r.airline)!;
    const row = rows.get(airline) ?? [airline];
    const to = atCode.get(r.to)!;
    row.push(to - (before.get(row) ?? 0), r.n, r.quiet);
    minutes.set(row, [...(minutes.get(row) ?? []), took.get(`${r.from}-${r.to} ${r.airline}`) ?? 0]);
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

  const filters: FiltersFile = {
    license: routesFile.license,
    source: routesFile.source,
    minutes: from.map((rows) => [...rows.values()].map((row) => minutes.get(row)!)),
    alliances,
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
  const near: NearFile = {};
  for (const [code, , , , lat, lon] of spots.airports) {
    if (!atCode.has(code)) continue;
    const counts = CHAINS.map(() => 0);
    for (let i = first(lat - 0.6); i < sorted.length && lats[i]! < lat + 0.6; i++) {
      const hotel = sorted[i]!;
      if (within({ lat, lon, reach: NEAR_AIRPORT }, hotel)) counts[CHAINS.findIndex((c) => c.id === hotel.chain)]!++;
    }
    if (counts.some(Boolean)) near[code] = counts;
  }
  return new Map([["routes.json", JSON.stringify(routesFile)], ["airports.json", JSON.stringify(spots)], ["near.json", JSON.stringify(near)], ["filters.json", JSON.stringify(filters)]]);
}

/** The packed files from the committed data, and a folder name that changes when they do. Null when there are none to show. */
export function packCommittedFlights(folder = join(import.meta.dirname, "../../data")): { version: string; files: Map<string, string> } | null {
  const read = <T>(name: string) => JSON.parse(readFileSync(join(folder, name), "utf8")) as T;
  if (!existsSync(join(folder, "flights.json"))) return null;
  try {
    const lists = read<{ airlines: Names; alliances?: Partial<Record<Alliance, string[]>> }>("airlines.json");
    const files = packFlights(
      read<FlightsFile>("flights.json"),
      read<AirportsFile>("airports.json"),
      lists.airlines,
      read<{ hotels: Hotel[] }>("hotels.json").hotels,
      lists.alliances,
    );
    const hash = createHash("sha256");
    for (const [name, body] of files) hash.update(name).update(body);
    return { version: `flights-${hash.digest("hex").slice(0, 10)}`, files };
  } catch (error) {
    console.warn(`::warning::Built without flights: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}
