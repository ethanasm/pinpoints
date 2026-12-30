import { expect, test } from "vitest";
import type { LinesFile, TownsFile } from "../../../shared/packed.ts";
import { packCommittedTrains } from "../../../tools/site/trains.ts";
import { Net, overnight, stretches, weekly } from "./net.ts";
import { buildTrainIndex, searchTrains } from "./search.ts";
import { readTrains, START, writeTrains } from "./view.ts";
import { clock, credit, dayLater, long, often, remarks } from "./words.ts";

const EVERY = 127;
const towns: TownsFile = {
  license: "", source: "",
  towns: [
    ["alpha-fr", "Alpha", "", "FR", ["Alfa"], [["East", 48, 2, 60], ["West", 48.01, 2.01, 60, [0, 0, 2, 0, 0, 0, 0]]]],
    ["beta-fr", "Beta", "", "FR", [], [["", 46, 3, 60]]],
    ["gamma-at", "Gamma", "", "AT", [], [["", 47, 10, 60, [1, 0, 0, 0, 0, 0, 0]]]],
    ["delta-fr", "Delta", "", "FR", [], [["", 45, 4, 60]], "Omega"],
  ],
};
/** Station numbers: 0 and 1 in Alpha, 2 Beta, 3 Gamma, 4 Delta. */
const file = (trains: LinesFile["trains"], more: Partial<LinesFile> = {}): LinesFile => ({ id: "fr", source: "Rail, https://rail.example", license: "", country: "FR", week: "2027-01-11", read: "2026-12-30", trains, ...more });
const net = new Net(towns, [
  file([
    // Alpha East, Beta at 60 (5 minutes there), Delta at 125. At 8:00 every day and 10:00 on Monday.
    ["Rail", "Fast", [0, 2, 2], [60, 5, 60], [[420, EVERY, "1"], [540, 1, "2"]], ""],
    // The same train again, coupled on.
    ["Rail", "Fast", [0, 2], [60], [[420, EVERY, "1b"]], ""],
    // Overnight from Alpha West to Beta: 23:30 to 6:30.
    ["Sleeper", "Night", [1, 1], [420], [[1350, 64, "9"]], ""],
  ]),
  // Beta to Gamma: at 9:10 (too soon after 9:00), 9:20 and 21:00. Only off at Gamma, and the last comes just after midnight.
  file([["Alp", "EC", [2, 1], [200], [[490, EVERY, "20"], [500, EVERY, "21"], [1200, EVERY, "22"]], ""]], { id: "ch", country: "CH", asOf: "2026-11-01", source: "Alp" }),
], "2026-12-30");
const spot = (id: string) => net.spot(id)!;

test("trains a week count each once, coupled ones and all", () => {
  const [beta, delta] = net.destinations(spot("alpha-fr")).sort((a, b) => b.n - a.n);
  expect([beta!.town.name, beta!.n, beta!.best]).toEqual(["Beta", 9, 60]);
  expect([delta!.town.name, delta!.n, delta!.best]).toEqual(["Delta", 8, 125]);
  expect(beta!.companies.map((c) => c.name)).toEqual(["Rail", "Sleeper"]);
  expect(weekly(net.rides(spot("alpha-fr"), spot("beta-fr"), "rail"))).toBe(8);
});

test("a station has only its own trains, and one through the night says so", () => {
  const [only, ...rest] = net.destinations(spot("alpha-fr.west"));
  expect([only!.town.id, only!.night, rest.length]).toEqual(["beta-fr", true, 0]);
  expect(net.rides(spot("alpha-fr"), spot("beta-fr"), "rail").some(overnight)).toBe(false);
});

test("each weekday has its own trains, by the clock where they leave", () => {
  const rides = net.rides(spot("alpha-fr"), spot("beta-fr"));
  const on = (day: number) => net.tripsOn(rides, day).map((t) => clock(t.leaves, 60));
  expect(on(0)).toEqual(["8:00 AM", "10:00 AM"]);
  expect(on(1)).toEqual(["8:00 AM"]);
  expect(on(6)).toEqual(["8:00 AM", "11:30 PM"]);
  const night = net.tripsOn(rides, 6)[1]!;
  expect([clock(night.arrives, 60), dayLater(night.arrives, 60)]).toEqual(["6:30 AM", "next day"]);
});

test("one change leaves time to change, and skips what gets there no sooner", () => {
  const ways = net.oneChange(spot("alpha-fr"), spot("gamma-at"), 1);
  expect(ways.map((w) => [clock(w.first.leaves, 60), w.wait, clock(w.then.leaves, 60), w.total])).toEqual([["8:00 AM", 20, "9:20 AM", 280]]);
  // The night train gets in on Monday morning, in time for that day's 9:10.
  expect(net.oneChange(spot("alpha-fr.west"), spot("gamma-at"), 6).map((w) => [w.wait, dayLater(w.then.arrives, 60)])).toEqual([[160, "next day"]]);
  expect(net.oneChange(spot("alpha-fr.west"), spot("gamma-at"), 0)).toEqual([]);
});

test("a map draws each stretch once", () => {
  expect(stretches(net.destinations(spot("alpha-fr")).flatMap((d) => d.rides)).length).toBe(3);
});

test("a file too old to trust is left out, unless nobody updates it", () => {
  const later = new Net(towns, [file([["Rail", "Fast", [0, 2], [60], [[420, EVERY, "1"]], ""]]), file([["Alp", "EC", [2, 1], [200], [[500, EVERY, ""]], ""]], { id: "kr", country: "KR", asOf: "2026-11-01" })], "2027-03-01");
  expect(later.spot("alpha-fr")).toBeUndefined();
  expect([...later.companies.keys()]).toEqual(["alp"]);
});

test("a train put together from two files needs both", () => {
  const joined = file([["Rail", "EC", [0, 2], [60], [[420, EVERY, ""]], "", ["fr", "de"]]], { id: "joined", country: "" });
  expect(new Net(towns, [file([]), joined], "2026-12-30").lines).toEqual([]);
  expect(new Net(towns, [file([]), file([], { id: "de" }), joined], "2026-12-30").lines.length).toBe(1);
});

test("what's missing or old is said", () => {
  expect(remarks(net, [spot("alpha-fr")], [])).toEqual([]);
  expect(remarks(net, [spot("gamma-at")], net.feeds).map((r) => r.title)).toEqual(["Many trains in Austria are missing.", "Timetable from November 1, 2026."]);
  expect(credit(net.feeds)).toBe("Rail and Alp");
});

test("searches find a company, a city by any name, a station and a route", () => {
  const index = buildTrainIndex(net);
  const find = (text: string, now = START) => searchTrains(net, index, text, now).map((h) => `${h.kind} ${h.title}, ${h.right}`);
  expect(find("rail")[0]).toBe("company Rail, 3 places");
  expect(find("alfa")[0]).toBe("city Alpha, 2 places");
  expect(find("alpha west")[0]).toBe("station Alpha West, 1 place");
  expect(find("omega")[0]).toBe("city Delta, 0 places");
  for (const text of ["alpha to beta", "from alpha to beta", "alpha-beta", "alpha beta", "beta from alpha", "trains to beta from alpha", "Alpha → Beta"]) expect(find(text)[0], text).toBe("route Alpha to Beta, 9 a week");
  expect(find("gamma", { ...START, from: "alpha-fr" })[0]).toBe("route Alpha to Gamma, No direct train");
  // Austria's own timetable isn't here, so a number would mislead.
  expect(find("beta to gamma")[0]).toBe("route Beta to Gamma, Direct");
  expect(find("rail alpha")[0]).toBe("company Rail from Alpha, 2 places");
});

test("addresses come back as they were", () => {
  for (const url of ["?train", "?train=paris-fr", "?train=paris-fr.gare-du-nord", "?train=paris-fr~lyon-fr&day=sun", "?rail=amtrak", "?train=paris-fr&rail=sncf&chain=hyatt", "?train=paris-fr&by=station"]) expect(writeTrains(readTrains(url))).toBe(url);
  expect(readTrains("?train=a<b~lyon-fr").from).toBe("");
});

test("counts, times and clocks read as people say them", () => {
  expect([3, 7, 13, 14, 38].map(often)).toEqual(["3 a week", "1 a day", "13 a week", "2 a day", "about 5 a day"]);
  expect([45, 60, 116].map(long)).toEqual(["45m", "1h 00m", "1h 56m"]);
  expect([clock(-30, 60), clock(690, 60), clock(1440, 0)]).toEqual(["12:30 AM", "12:30 PM", "12:00 AM"]);
});

test("the committed data makes a network with every country in it", () => {
  const { files } = packCommittedTrains(undefined, "2026-12-30")!;
  const real = new Net(JSON.parse(files.get("towns.json")!) as TownsFile, [...files].filter(([n]) => n !== "towns.json").map(([, body]) => JSON.parse(body) as LinesFile), "2026-12-30");
  expect(real.covered.size).toBeGreaterThanOrEqual(22);
  const [paris, lyon] = [real.spot("paris-fr")!, real.spot("lyon-fr")!];
  expect(paris.stations.map((s) => s.name)).toContain("Gare de Lyon");
  expect(weekly(real.rides(paris, lyon))).toBeGreaterThan(150);
  // Both ends of the scale: next door, and three nights.
  expect(Math.max(...real.lines.map((l) => l.arrives.at(-1)!))).toBeLessThan(6 * 1440);
  expect(real.lines.every((l) => l.arrives.every((t, i) => l.leaves[i]! >= t && (!i || t >= l.leaves[i - 1]!)))).toBe(true);
});
