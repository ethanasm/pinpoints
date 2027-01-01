// The hotels that an airport or a station says are near it, against the list that opens for them, with all of today's data.
import { join } from "node:path";
import { expect, test } from "vitest";
import { CHAINS } from "../../shared/chains.ts";
import { packCommittedFlights } from "../../tools/site/flights.ts";
import { packCommitted } from "../../tools/site/pack.ts";
import { packCommittedTrains } from "../../tools/site/trains.ts";
import { Data } from "./data.ts";
import { Net as Flights } from "./flights/net.ts";
import { hotelsAt as atAirport } from "./flights/page.ts";
import { Net as Trains } from "./trains/net.ts";
import { hotelsAt as atStation } from "./trains/page.ts";

const folder = join(import.meta.dirname, "../../data");
const files = packCommitted(folder).files;
const data = await Data.load(async (name) => JSON.parse(files.get(name)!));
const opened = async (area: string) => { const list = await data.hotelsIn(data.place(area)!); return CHAINS.map((c) => list.filter((h) => h.chain === c.id).length); };

test("every airport opens as many hotels of each chain as it says", async () => {
  const packed = packCommittedFlights(folder)!.files;
  const read = (name: string) => JSON.parse(packed.get(name)!);
  const net = new Flights(read("routes.json"), read("airports.json"), read("near.json"));
  const near = [...net.airports.values()].filter((a) => a.near.some(Boolean));
  expect(near.length).toBeGreaterThan(500);
  for (const a of near) expect(await opened(atAirport({ code: a.code, label: a.label, airports: [a] })!.area), a.code).toEqual(a.near);
}, 60_000);

test("and so does every station", async () => {
  const packed = packCommittedTrains(folder, "2026-12-30")!.files;
  const net = new Trains(JSON.parse(packed.get("towns.json")!), [...packed.keys()].filter((name) => name !== "towns.json").map((name) => JSON.parse(packed.get(name)!)), "2026-12-30");
  const near = [...net.stations.values()].filter((s) => s.near.some(Boolean));
  expect(near.length).toBeGreaterThan(500);
  for (const s of near) expect(await opened(atStation([s], "")!.area), s.label).toEqual(CHAINS.map((_, i) => s.near[i] ?? 0));
}, 60_000);
