// Several filters at once, against the small made-up map whose answers were worked out by hand (web/e2e/atlas/).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { AirportSpots, FiltersFile, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { isOpen, readMemory } from "../../../mobile/src/pay/pass.ts";
import { makeServer } from "../../../mobile/src/pay/server.ts";
import { freeOf, needsPro, shownOf } from "../../../shared/pro.ts";
import { access, links } from "../../e2e/atlas/contract.json";
import { readFlights } from "./view.ts";
import { CHAINS } from "../../../shared/chains.ts";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import { explore, Extra, type Asked } from "./explore.ts";
import { Net } from "./net.ts";

const atlas = join(import.meta.dirname, "../../e2e/atlas");
const { one: free, later } = JSON.parse(readFileSync(join(atlas, "expected.json"), "utf8")) as { one: Record<string, string[]>; later: Record<string, string[]> };

function open(folder?: string) {
  const { files } = packCommittedFlights(folder)!;
  const read = <T>(name: string) => JSON.parse(files.get(name)!) as T;
  const routes = read<RoutesFile>("routes.json");
  return { routes, filters: read<FiltersFile>("filters.json"), net: new Net(routes, read<AirportSpots>("airports.json"), read<NearFile>("near.json")) };
}
const one = open(join(atlas, "one"));
const extra = new Extra(one.routes, one.filters);
type Short = Omit<Asked, "from">;
const codes = (list: readonly { airports: { airport: { code: string } }[] }[]) => list.flatMap((p) => p.airports.map((a) => a.airport.code)).sort();
const ask = (from: string, asked: Short = {}, more = extra) => {
  const { places, untimed, ignored } = explore(one.net, more, { from: from.split("+").map((code) => one.net.spot(code)!), ...asked });
  return { places: codes(places), untimed: codes(untimed), ...(ignored.length && { ignored }) };
};
const BOTH: Short = { chains: ["hyatt", "marriott"] };

test("one place and one program answer as the page does today", () => {
  expect(ask("SFO").places).toEqual(free["P04 from SFO"]);
  expect(ask("BOS").places).toEqual(free["from BOS"]);
  expect(ask("SFO", { chains: ["hyatt"] }).places).toEqual(free["P05 from SFO with hyatt"]);
});

test("either program, two travelers, six hours each and an alliance, then taken off again", () => {
  const six: Short = { ...BOTH, most: 360 };
  const steps: [string, Short, string][] = [
    ["SFO", BOTH, "P10 SFO, hyatt or marriott"], ["SFO+BOS", six, "P10 and BOS within 360 minutes"],
    ["SFO+BOS", { ...six, alliance: "STAR_ALLIANCE" }, "P10 and Star Alliance from both"], ["SFO+BOS", six, "P10 and BOS within 360 minutes"], ["SFO", BOTH, "P10 SFO, hyatt or marriott"],
  ];
  for (const [from, asked, answer] of steps) expect(ask(from, asked), answer).toEqual({ places: later[answer], untimed: [] });
  expect(ask("BOS+SFO", six).places).toEqual(ask("SFO+BOS", six).places);
});

test("the most minutes count, one more doesn't, and each filter works by itself", () => {
  // Boston to Seattle takes 370.
  expect([369, 370].map((most) => ask("BOS", { most }).places.includes("SEA"))).toEqual([false, true]);
  expect(ask("SFO", { most: 1 })).toEqual({ places: [], untimed: [] });
  expect(ask("SFO", { airline: "ASA" }).places).toEqual(["SEA"]);
  expect(ask("SFO", { alliance: "ONEWORLD" }).places).toEqual(["SEA"]);
  expect(ask("SFO", { alliance: "SKYTEAM" }).places).toEqual([]);
  expect(ask("SFO", { airline: "ASA", alliance: "STAR_ALLIANCE" }).places).toEqual([]);
});

test("a time that isn't known is no yes and no zero, and is counted apart", () => {
  // United from San Francisco to Denver, not timed.
  const filters = structuredClone(one.filters);
  const at = one.routes.codes.indexOf("SFO");
  const row = one.routes.routes[at]!.findIndex(([airline]) => one.routes.airlines[airline!]![0] === "UAL");
  filters.minutes[at]![row]![0] = 0;
  const gap = new Extra(one.routes, filters);
  expect(ask("SFO", { ...BOTH, most: 360 }, gap)).toEqual({ places: ["ORD", "SEA"], untimed: ["DEN"] });
  expect(ask("SFO", BOTH, gap)).toEqual({ places: ["DEN", "ORD", "SEA"], untimed: [] });
  // Not in the running anyway, so not worth a mention.
  expect(ask("SFO", { chains: ["marriott"], alliance: "ONEWORLD", most: 360 }, gap)).toEqual({ places: [], untimed: [] });
});

test("older data, or times that belong to other routes, offer no filter and say nothing false", () => {
  const all = free["P04 from SFO"];
  for (const file of [null, { ...one.filters, minutes: one.filters.minutes.slice(1) }, { ...one.filters, minutes: one.filters.minutes.map((rows) => rows.map(() => [90])) }]) {
    const none = new Extra(one.routes, file);
    expect(none.times).toBe(false);
    expect(ask("SFO", { most: 1 }, none)).toEqual({ places: all, untimed: [], ignored: ["most"] });
  }
  // A filter that can't be applied is named, and isn't an answer of none.
  const older = new Extra(one.routes, { ...one.filters, alliances: {} });
  expect(ask("SFO", { alliance: "SKYTEAM", most: 360 }, older)).toEqual({ places: all, untimed: [], ignored: ["alliance"] });
  expect(ask("SFO", { chains: ["hyatt"], alliance: "SKYTEAM", most: 1 }, new Extra(one.routes, null))).toEqual({ places: free["P05 from SFO with hyatt"], untimed: [], ignored: ["alliance", "most"] });
  expect([new Extra(one.routes, null).alliances, extra.alliances, extra.times]).toEqual([false, true, true]);
});

test("a route tracked too seldom to count is still a route, with no number", () => {
  // Nine flights a week back and one there: a gap in the tracking.
  const routes: RoutesFile = { ...one.routes, codes: ["DEN", "SFO"], routes: [[[0, 1, 9, 0]], [[0, 0, 1, 0]]], airlines: [["UAL", "United", "UA"]] };
  const spots = ["DEN", "SFO"].map((code): AirportSpots["airports"][number] => [code, code, code, "US", 40, -100, -1]);
  const net = new Net(routes, { license: "", source: "", airports: spots }, {});
  const timed = new Extra(routes, { license: "", source: "", minutes: [[[150]], [[150]]], alliances: {} });
  expect(explore(net, timed, { from: [net.spot("SFO")!], most: 360 }).places.map((p) => [p.code, p.ways[0]![0]!.n])).toEqual([["DEN", 0]]);
});

test("two travelers can land at two airports of one city, and a traveler's own city is no destination", () => {
  // San Francisco to Newark and Boston to JFK. Both also fly to each other.
  const routes: RoutesFile = { license: "", source: "", week: ["2026-12-21", "2026-12-27", 7], codes: ["BOS", "EWR", "JFK", "SFO"], airlines: [["UAL", "United", "UA"]], routes: [[[0, 2, 7, 0, 1, 7, 0]], [[0, 3, 9, 0]], [[0, 0, 7, 0]], [[0, 0, 7, 0, 1, 9, 0]]] };
  const spot = (code: string): AirportSpots["airports"][number] => [code, code, code, "US", 40, -74, -1];
  const near = (hyatt: number) => CHAINS.map(({ id }) => (id === "hyatt" ? hyatt : 0));
  const net = new Net(routes, { license: "", source: "", airports: routes.codes.map(spot) }, { EWR: near(1), JFK: near(2) });
  const { places } = explore(net, new Extra(routes, null), { from: [net.spot("SFO")!, net.spot("BOS")!], chains: ["hyatt"] });
  expect(places.map((p) => [p.code, p.label])).toEqual([["NYC", "New York"]]);
  expect(places[0]!.ways.map((ways) => ways.map((w) => `${w.from.code}-${w.to.code} ${w.n}`))).toEqual([["SFO-EWR 9"], ["BOS-JFK 7"]]);
  // Each airport's own count: one hotel may be near both.
  expect(places[0]!.airports.map((a) => [a.airport.code, a.hotels])).toEqual([["JFK", 2], ["EWR", 1]]);
  // The same place twice is the same as once.
  const twice = explore(net, new Extra(routes, null), { from: [net.spot("SFO")!, net.spot("SFO")!] });
  expect(codes(twice.places)).toEqual(["BOS", "EWR"]);
});

test("the real data answers in time, with times and alliances that make sense", () => {
  const { routes, filters, net } = open();
  const real = new Extra(routes, filters);
  const from = ["SFO", "BOS"].map((code) => net.spot(code)!);
  const started = performance.now();
  const star = explore(net, real, { from, chains: ["hyatt", "marriott"], alliance: "STAR_ALLIANCE", most: 360 });
  expect(performance.now() - started).toBeLessThan(200);
  expect(star.places.map((p) => p.label)).toContain("Denver");
  // Each can be opened by its code, Nairobi too, where only one of two airports has flights.
  const places = [...explore(net, real, { from: [net.spot("DXB")!] }).places, ...explore(net, real, { from: [net.spot("LHR")!] }).places];
  expect(places.length).toBeGreaterThan(300);
  expect(places.filter((p) => !net.spot(p.code))).toEqual([]);
  const all = star.places.flatMap((p) => p.ways.flat().flatMap((w) => w.legs));
  expect(all.filter((leg) => !(real.minutes(leg)! <= 360) || !real.isIn(leg.airline.code, "STAR_ALLIANCE"))).toEqual([]);
});

// These are the inputs to the future handoff. No screen or live account is needed.
test.each(["SFO+BOS", "BOS+SFO"])("the Boston choice matches the VPT draft in either order: %s", (order) => {
  const draft = links.find(({ draft }) => draft.origin === "BOS")!.draft;
  const asked: Asked = { ...BOTH, from: order.split("+").map((code) => one.net.spot(code)!), alliance: "STAR_ALLIANCE", most: 360 };
  expect(needsPro(asked)).toEqual(["programs", "places", "alliance", "time"]);
  const result = explore(one.net, extra, asked);
  expect(result.ignored).toEqual([]);
  const preview = shownOf(result.places, asked, false);
  expect(codes(preview.shown)).toEqual(["DEN"]);
  expect(preview.more).toBe(0);
  const [denver] = preview.shown;
  const chosen = denver!.ways.flat().find((way) => way.from.code === "BOS")!;
  expect(draft).toMatchObject({ origin: chosen.from.code, dest: chosen.to.code, alliance: asked.alliance, nonstop: true });
  expect(draft).not.toHaveProperty("airline");
  expect(draft).not.toHaveProperty("hotel_program");

  // A downgrade changes the available search, never the user's earlier choice.
  const reduced = freeOf(asked);
  expect(needsPro(reduced)).toEqual([]);
  expect(reduced.from.map((spot) => spot.code)).toEqual([order.split("+")[0]]);
  expect(reduced.chains).toEqual(["hyatt"]);
  expect(asked.from.map((spot) => spot.code)).toEqual(order.split("+"));
  expect(asked.chains).toEqual(["hyatt", "marriott"]);
  const freePlaces = explore(one.net, extra, reduced).places;
  expect(new Set(freePlaces.flatMap((p) => p.ways.flat().map((way) => way.from.code)))).toEqual(new Set([order.split("+")[0]]));
});

test("the free carrier choice and the VPT return refer to the same route", () => {
  const draft = links.find(({ draft }) => draft.source === "pinpoints_ios" && draft.airline === "UA")!.draft;
  const back = links.find(({ draft }) => draft.return_to)!.draft.return_to!;
  const view = readFlights(new URL(back).search);
  const asked = { from: [one.net.spot(view.from)!], airline: "UAL", month: 4 };
  expect(needsPro(asked)).toEqual([]);
  const { places } = explore(one.net, extra, asked);
  // Seattle is served only by Alaska. An unfiltered search would still find Denver.
  expect(codes(places)).toEqual(["DEN", "HNL", "ORD"]);
  const denver = places.find((place) => place.code === "DEN")!;
  const flight = denver.ways[0]![0]!.legs[0]!;
  expect(flight.airline.code).toBe("UAL");
  expect(draft).toMatchObject({ origin: flight.from.code, dest: flight.to.code, airline: flight.airline.iata });
});

test.each(access)("the timed search follows the cached VPT answer: $case", async ({ answer, open }) => {
  const asked = { from: [one.net.spot("SFO")!], most: 360 };
  const { places } = explore(one.net, extra, asked);
  expect(places.map((p) => p.code)).toEqual(["DEN", "ORD", "SEA", "HNL"]);
  const server = makeServer("", async () => Response.json({
    id: "traveler", access: answer.active, bundledUntil: answer.access_until, subscriptions: [],
  }), () => answer.checked_at);
  const account = await server.account("fixture");
  expect(account).not.toBeNull();
  const memory = readMemory(JSON.stringify({ apple: null, account }));
  const freeSearch = freeOf(asked);
  const all = explore(one.net, extra, freeSearch).places;
  for (const [at, pro] of open) {
    const allowed = isOpen(memory, Number(at));
    expect(allowed).toBe(pro);
    const { shown, more } = shownOf(places, asked, allowed);
    expect(shown.map((p) => p.code)).toEqual(pro ? ["DEN", "ORD", "SEA", "HNL"] : ["DEN", "ORD", "SEA"]);
    expect(more).toBe(pro ? 0 : 1);
    expect(codes(shownOf(all, freeSearch, allowed).shown)).toEqual(free["P04 from SFO"]);
  }
});
