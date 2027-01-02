// What Explore shows, against the small made-up map whose answers were worked out by hand (web/e2e/atlas/).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { Climate, CLIMATE_FORMAT, type ClimateRow } from "../../../shared/climate.ts";
import type { AirportSpots, FiltersFile, NearFile, RoutesFile } from "../../../shared/packed.ts";
import { packCommittedFlights } from "../../../tools/site/flights.ts";
import { Extra } from "../flights/explore.ts";
import { Net } from "../flights/net.ts";
import { sideOf } from "../url.ts";
import { cardOf, explorePage, freeView, dryWords, plainView, rowWords, settled, spotWords, withProgram, took, type Know } from "./page.ts";
import { readExplore, START, writeExplore, type View } from "./view.ts";

const atlas = join(import.meta.dirname, "../../e2e/atlas");
const { later, one: free } = JSON.parse(readFileSync(join(atlas, "expected.json"), "utf8")) as { one: Record<string, string[]>; later: Record<string, string[]> & { april: Record<string, { high: number; rain: number } | null> } };

function open(folder: string): Know {
  const { files } = packCommittedFlights(join(atlas, folder))!;
  const read = <T>(name: string) => JSON.parse(files.get(name)!) as T;
  const routes = read<RoutesFile>("routes.json");
  const april = (value: number) => Array.from({ length: 12 }, (_, i) => (i === 3 ? value : 999));
  const airports = Object.entries(later.april).flatMap(([code, m]): ClimateRow[] => (m ? [[code, april(Math.round(((m.high - 32) / 1.8) * 10)), april(m.rain), null]] : []));
  return {
    net: new Net(routes, read<AirportSpots>("airports.json"), read<NearFile>("near.json")), extra: new Extra(routes, read<FiltersFile>("filters.json")),
    climate: new Climate({ format: CLIMATE_FORMAT, license: "", source: "", years: [1991, 2020], built: "2027-01-01", airports }),
  };
}
const know = open("one");
const nothing: Know = { net: know.net, extra: new Extra({ codes: [], airlines: [], routes: [] }, null), climate: new Climate(null) };
const view = (patch: Partial<View>): View => ({ ...START, from: ["SFO"], ...patch });
const BOTH = view({ chains: ["hyatt", "marriott"] });
const at = (v: View, pro = true, k = know) => explorePage(k, v, pro)!;
const codes = (list: readonly { code: string }[]) => list.map((p) => p.code).sort();

test("an address and what it shows are the same both ways, and nonsense is left out", () => {
  for (const at of ["?explore", "?explore=SFO", "?explore=SFO~BOS&chain=marriott~hyatt&airline=UAL&alliance=star_alliance&most=360&month=4&warm&dry&to=DEN"]) expect(writeExplore(readExplore(at))).toBe(at);
  expect(readExplore("?explore=SFO~sfo~BOS~JFK&chain=x&alliance=y&most=9x&month=13&warm&to=DENV")).toEqual(view({ from: ["SFO", "BOS"] }));
  expect(sideOf("?explore=SFO&airline=UAL")).toBe("explore");
});

test("each filter gives what was worked out by hand, with Pro", () => {
  expect(codes(at(view({})).all)).toEqual(free["P04 from SFO"]);
  expect(codes(at(BOTH).all)).toEqual(later["P10 SFO, hyatt or marriott"]);
  const two = { ...BOTH, from: ["SFO", "BOS"], most: 360 };
  expect(codes(at(two).all)).toEqual(later["P10 and BOS within 360 minutes"]);
  expect(codes(at({ ...two, alliance: "STAR_ALLIANCE" }).all)).toEqual(later["P10 and Star Alliance from both"]);
  expect(codes(at({ ...two, month: 4, warm: true, dry: true }).all)).toEqual(later["P13 and April warm and dry, without the alliance"]);
  expect(at(two).sub).toBe("Reached nonstop from both SFO and BOS · 6h or less for each · Hyatt or Marriott");
});

test("a month by itself changes no place, and needs no Pro", () => {
  const page = at(view({ month: 4 }), false);
  expect(codes(page.shown)).toEqual(free["P04 from SFO"]);
  expect([page.preview, page.filtered, page.title]).toEqual([false, false, "4 nonstop destinations"]);
});

test("a place without weather is unknown, and is counted apart", () => {
  const page = at({ ...BOTH, month: 4, warm: true });
  expect([codes(page.all), page.unknown]).toEqual([["DEN"], 1]);
  const seattle = at({ ...BOTH, month: 4 }).all.find((p) => p.code === "SEA")!;
  expect(rowWords(know, seattle, page.from, { ...BOTH, month: 4 }, "F").sub).toBe("2h 05m · 1 Hyatt · Weather unknown");
  expect(cardOf(know, seattle, page.from, { ...BOTH, month: 4 }, "C").weather).toEqual({ title: "Typical April weather", high: "Unknown", rain: "Unknown" });
});

test("what is free shows everything, and what needs Pro shows three with the real count", () => {
  const hyatt = at(view({ chains: ["hyatt"], airline: "UAL" }), false);
  expect([hyatt.preview, hyatt.more]).toEqual([false, 0]);
  const three = at(BOTH, false);
  expect([three.title, three.shown.length, three.more, three.preview]).toEqual(["3 destinations match (showing all 3)", 3, 0, true]);
  const four = at(view({ most: 360 }), false);
  expect([four.title, four.shown.length, four.more]).toEqual(["Showing 3 of 4 matches", 3, 1]);
  expect(codes(four.all)).toEqual(codes(at(view({ most: 360 })).all));
  expect(at({ ...BOTH, from: ["SFO", "BOS"], most: 360 }, false).title).toBe("2 destinations match (showing all 2)");
  expect(at({ ...BOTH, month: 4, warm: true, dry: true }, false).title).toBe("1 destination matches (showing 1 of 1)");
  expect(at(view({ most: 10 }), false).title).toBe("0 destinations match these filters");
});

test("a filter that this copy of the data can't do is said, and neither sells nor cuts", () => {
  const page = at(view({ most: 60, alliance: "SKYTEAM", month: 4, warm: true }), false, nothing);
  expect(page.ignored).toEqual(["alliance", "most", "weather"]);
  expect([codes(page.shown), page.preview, page.filtered]).toEqual([free["P04 from SFO"], false, false]);
  expect(page.sub).toBe("Nonstop from SFO");
});

test("when nothing fits, each thing asked can be taken off alone, with what that gives", () => {
  const { loosen } = at(view({ from: ["SFO", "BOS"], chains: ["hyatt"], most: 10 }));
  expect(loosen.map((l) => [l.text, l.n])).toEqual([["Remove 10m limit", 2], ["Remove Hyatt", 0], ["Remove Boston", 0], ["Remove San Francisco", 0]]);
  expect(loosen[0]!.view.chains).toEqual(["hyatt"]);
});

test("back to what is free keeps the first place, the first program, the airline and the month", () => {
  expect(freeView(view({ from: ["SFO", "BOS"], chains: ["hyatt", "marriott"], airline: "UAL", alliance: "ONEWORLD", most: 360, month: 4, warm: true, dry: true, to: "DEN" })))
    .toEqual(view({ chains: ["hyatt"], airline: "UAL", month: 4 }));
});

test("a preview says what going back to what is free keeps and removes, and how many that gives", () => {
  const all = at(view({ from: ["SFO", "BOS"], chains: ["hyatt", "marriott"], alliance: "ONEWORLD", airline: "UAL", most: 360, month: 4, warm: true, dry: true }), false);
  expect(all.free).toMatchObject({ keeps: "SFO, Hyatt, United, and April weather", removes: "BOS, Marriott, oneworld, the 6h limit, and the warm and dry filter" });
  const one = at(view({ chains: ["hyatt"], most: 360 }), false);
  expect(one.free).toEqual({ keeps: "SFO and Hyatt", removes: "the 6h limit", n: at(view({ chains: ["hyatt"] })).all.length });
  expect([at(view({ chains: ["hyatt"] }), false).free, at(BOTH).free]).toEqual([null, null]);
});

test("a place whose time isn't known counts as one that may fit only if its weather may fit too", () => {
  // Nobody timed a flight, and only Denver is warm, Chicago isn't, and two are unknown.
  const untimed: Know = { ...know, extra: new Extra({ codes: ["SFO", "XXX"], airlines: [["X"]], routes: [[[0, 1, 1, 1]], []] }, { license: "", source: "", minutes: [[[60]], []], alliances: {} }) };
  expect([at(view({ most: 360 }), true, untimed).untimed, at(view({ most: 360, month: 4, warm: true }), true, untimed).untimed]).toEqual([4, 3]);
});

test("the address keeps only places that are known and apart, and clearing keeps both", () => {
  const from = (...codes: string[]) => settled(know.net, view({ from: codes })).from;
  expect([from("ZZZ", "SFO"), from("SFO", "BOS"), from("ZZZ")]).toEqual([["SFO"], ["SFO", "BOS"], ["ZZZ"]]);
  const metro = open("metro");
  const [one] = metro.net.cities.values();
  if (one) expect(settled(metro.net, view({ from: [one.code, one.airports[0]!.code] })).from).toEqual([one.code]);
  expect(plainView(view({ from: ["SFO", "BOS"], most: 60, month: 4 }))).toEqual(view({ from: ["SFO", "BOS"] }));
});

test("each program is counted by what it gives with the rest of what is asked", () => {
  const two = view({ from: ["SFO", "BOS"], most: 360 });
  expect(["hyatt", "marriott"].map((c) => withProgram(know, two, c as "hyatt"))).toEqual(["hyatt", "marriott"].map((c) => at({ ...two, chains: [c as "hyatt"] }).all.length));
});

test("two people who land at different airports are told so", () => {
  const page = at(view({ from: ["SFO", "BOS"] }));
  const [sfo, bos] = page.from;
  const place = page.all.find((p) => p.code === "DEN")!;
  expect(cardOf(know, place, [sfo!, bos!], START, "F").apart).toBe("");
  const elsewhere = { ...place, ways: [place.ways[0]!, place.ways[1]!.map((way) => ({ ...way, to: know.net.airports.get("ORD")! }))] };
  expect(cardOf(know, elsewhere, [sfo!, bos!], START, "F").apart).toBe("You would land at different airports: DEN from San Francisco, and ORD from Boston.");
});

test("for two people the fastest time to each airport comes first, and no flight isn't the same as an unknown time", () => {
  const { net, extra } = know;
  const spots = ["SFO", "BOS"].map((code) => net.spot(code)!);
  /** As if these airports were one city's. */
  const city = (ways: string[][], airports: string[]) => ({
    code: "DEN", label: "Twin Cities", airports: airports.map((code) => ({ airport: net.airports.get(code)!, hotels: 0 })),
    ways: ways.map((to, i) => to.map((code) => { const legs = net.legs(spots[i]!).filter((leg) => leg.to.code === code); return { from: legs[0]!.from, to: legs[0]!.to, legs, n: 14 }; })),
  });
  const words = (ways: string[][], airports: string[], patch: Partial<View> = {}, k = know) => cardOf(k, city(ways, airports), spots, view({ from: ["SFO", "BOS"], ...patch }), "F");
  const rows = (...all: Parameters<typeof words>) => Object.fromEntries(words(...all).meet!.rows.map((r) => [r.code, r.times]));
  const all = words([["DEN", "ORD"], ["DEN", "ORD"]], ["DEN", "ORD"]);
  expect(all.meet!.heads).toEqual(["From SFO", "From BOS"]);
  expect(all.meet!.fine).toBe("Fastest flight from each. Time in the air.");
  expect(rows([["DEN", "ORD"], ["DEN", "ORD"]], ["DEN", "ORD"])).toEqual({ DEN: ["2h 30m", "4h 30m"], ORD: ["4h", "2h 30m"] });
  // Both can land at one, and that they needn't is for whoever asks.
  expect([all.apart, all.split!.ways.length]).toEqual(["", 2]);
  expect(all.split!.ways).toContainEqual({ legs: ["SFO → DEN 2h 30m", "BOS → ORD 2h 30m"], apart: expect.stringMatching(/^\d+ miles apart$/) as string });
  expect(all.split!.text).toMatch(/or both fly to (DEN or ORD|ORD or DEN)\.$/);
  // Too long, never flown, and not known.
  expect(rows([["DEN"], ["ORD"]], ["DEN", "ORD", "HNL"], { most: 200 })).toEqual({ DEN: ["2h 30m", "None fits"], ORD: ["None fits", "2h 30m"], HNL: ["None fits", "No nonstop"] });
  expect(words([["DEN"], ["ORD"]], ["DEN", "ORD"], { most: 200 })).toMatchObject({ split: null, apart: expect.stringContaining("different airports") as string });
  expect(rows([["DEN"], ["DEN"]], ["DEN"], {}, nothing)).toEqual({ DEN: ["Unknown", "Unknown"] });
  expect(rows([["DEN"], ["DEN"]], ["DEN"], {}, { ...nothing, timing: true })).toEqual({ DEN: ["Loading…", "Loading…"] });
  const some = new Extra({ codes: [], airlines: [], routes: [] }, null);
  some.minutes = (leg) => (leg.from.code === "SFO" ? extra.minutes(leg) : undefined);
  Object.assign(some, { times: true });
  expect(rows([["DEN"], ["ORD"]], ["DEN", "ORD"], { most: 200 }, { ...know, extra: some })).toEqual({ DEN: ["2h 30m", "Unknown"], ORD: ["None fits", "Unknown"] });
  // One person has none of it.
  expect(cardOf(know, city([["DEN"]], ["DEN"]), [spots[0]!], view({}), "F")).toMatchObject({ meet: null, split: null });
});

test("the map moves when other places fit, though as many", () => {
  expect(at(view({ chains: ["hyatt"] })).scene.key).not.toBe(at(view({ chains: ["marriott"] })).scene.key);
  expect([dryWords("F"), dryWords("C")]).toEqual(["Dry, up to 1.57 in of rain and snow", "Dry, up to 40 mm of rain and snow"]);
});

test("the same place twice is one, and a city says its airports", () => {
  expect(at(view({ from: ["SFO", "QBA"] })).from.map((f) => f.code)).toEqual(["SFO"]);
  const metro = open("metro");
  const city = metro.net.spot("NYC");
  if (city) expect(spotWords(city)).toMatch(/^New York area · /);
  expect(spotWords(know.net.spot("SFO")!)).toBe("San Francisco · SFO");
  expect([59, 60, 125].map(took)).toEqual(["59m", "1h", "2h 05m"]);
});

test("a place's card has each airport with its own airlines and hotels, the busiest first", () => {
  const metro = open("metro");
  const page = explorePage(metro, view({}), true)!;
  const { sub, airports } = cardOf(metro, page.all[0]!, page.from, START, "F");
  expect(sub).toBe("Nonstop from San Francisco");
  expect(airports.map((a) => [a.code, a.name, a.ways.map((w) => [w.from, w.legs.map((l) => [l.name, l.often])])])).toEqual([
    ["EWR", "Newark", [["", [["United", "≈20/wk"]]]]], ["JFK", "JFK", [["", [["Delta", "≈14/wk"]]]]],
  ]);
  // Two people each have their own flights there, and both what they asked.
  const both = at(view({ from: ["SFO", "BOS"], most: 360 }));
  const denver = cardOf(know, both.all.find((p) => p.code === "DEN")!, both.from, view({ from: ["SFO", "BOS"], most: 360 }), "F");
  expect(denver.sub).toBe("Nonstop from San Francisco and Boston · 6h or less for each");
  expect(denver.airports.map((a) => [a.name, a.ways.map((w) => w.from)])).toEqual([["Nonstop flights", ["From San Francisco, SFO", "From Boston, BOS"]]]);
});

test("what was asked is counted and said without where from", () => {
  const said = (patch: Partial<View>) => { const { on, asked } = at(view(patch)); return [on, asked]; };
  expect(said({})).toEqual([0, ""]);
  expect(said({ chains: ["marriott", "hyatt"], most: 360 })).toEqual([2, "6h or less · Marriott or Hyatt"]);
  expect(said({ month: 4 })).toEqual([1, "Weather in April"]);
  expect(said({ month: 4, warm: true })).toEqual([1, "warm in April"]);
});

test("over a phone's list the hotels near one airport are one number", () => {
  const two = view({ chains: ["marriott", "hyatt"] });
  const page = at(two);
  const seattle = page.all.find((p) => p.airports[0]!.hotels > 1)!;
  expect(rowWords(know, seattle, page.from, two, "F", true).sub).toContain(`${seattle.airports[0]!.hotels} hotels`);
});
