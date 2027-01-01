// What searches answer today, against a small made-up map whose answers were worked out by hand (web/e2e/atlas/).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { ChainId } from "../../../shared/chains.ts";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import { packCommitted } from "../../../tools/site/pack.ts";
import { Data } from "../data.ts";
import { chainAt, Net } from "./net.ts";
import { airportPage, hotelsAt } from "./page.ts";
import { readFlights } from "./view.ts";

const folder = join(import.meta.dirname, "../../e2e/atlas");
const expected = JSON.parse(readFileSync(join(folder, "expected.json"), "utf8")) as {
  one: Record<"P04 from SFO" | "from BOS" | "P05 from SFO with hyatt" | "from SFO with marriott", string[]> & { "hotels near": Record<string, string[]> };
  metro: { "hyatt near": Record<string, string[]> };
};

async function open(set: string) {
  const [flights, hotels] = [packCommittedFlights(join(folder, set))!.files, packCommitted(join(folder, set)).files];
  const read = <T>(name: string) => JSON.parse(flights.get(name)!) as T;
  return { net: new Net(read("routes.json"), read("airports.json"), read("near.json")), data: await Data.load(async (name) => JSON.parse(hotels.get(name)!)) };
}
const one = await open("one");
const metro = await open("metro");
const found = (query: string) => {
  const view = readFlights(query);
  const page = airportPage(one.net, one.net.spot(view.from)!, view);
  return { list: page.groups.flatMap(([, list]) => list.map((d) => d.to.code)).sort(), pins: page.scene.dots.filter((d) => !d.main).map((d) => d.place.id).sort(), title: page.title };
};
/** The hotels someone sees on opening "hotels" at the end of a route, as the card does it. */
async function opened({ net, data }: typeof one, code: string, chain?: ChainId): Promise<string[]> {
  const at = hotelsAt(net.spot(code)!);
  return at ? (await data.hotelsIn(data.place(at.place || at.area)!)).filter((h) => !chain || h.chain === chain).map((h) => h.id).sort() : [];
}

test.each([
  ["?fly=SFO", expected.one["P04 from SFO"]],
  ["?fly=BOS", expected.one["from BOS"]],
  ["?fly=SFO&chain=hyatt", expected.one["P05 from SFO with hyatt"]],
  ["?fly=SFO&chain=marriott", expected.one["from SFO with marriott"]],
])("%s has the same places in its list and on its map, and no others", (query, codes) => {
  expect(found(query)).toMatchObject({ list: codes, pins: codes });
});

test("the title counts what the list has", () => {
  expect(found("?fly=SFO").title).toBe("4 nonstop destinations from San Francisco");
  expect(found("?fly=SFO&chain=hyatt").title).toMatch(/^2 of 4 nonstop destinations have /);
});

test("a destination opens the hotels that it was listed for", async () => {
  for (const [code, ids] of Object.entries(expected.one["hotels near"])) expect(await opened(one, code), code).toEqual(ids);
});

test("a hotel near two airports counts for both", () => {
  for (const [code, ids] of Object.entries(expected.metro["hyatt near"])) expect(metro.net.airports.get(code)!.near[chainAt("hyatt")], code).toBe(ids.length);
});

// Fails today, and is the first thing for P1 to change: the count is of hotels within 40 miles of the airport, but the
// list it opens is of the city, or of a square around the airport. Take `.fails` away with the fix.
test.fails("a destination opens as many hotels as it says, where some are outside the city", async () => {
  expect(await opened(metro, "JFK", "hyatt")).toEqual(expected.metro["hyatt near"]["JFK"]);
});

// Passing 1 program only is how it is until P2, which takes either of two.
test("only one program can be picked on this side", () => {
  expect(readFlights("?fly=SFO&chain=hyatt~marriott").chain).toBe("");
});
