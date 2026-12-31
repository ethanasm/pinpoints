import { expect, test } from "vitest";
import type { LinesFile, TownsFile } from "../../../shared/packed.ts";
import { packCommittedTrains } from "../../../tools/site/trains.ts";
import { namedAt, namedServices, servicesAt, servicesOf } from "./service.ts";
import { Net, overnight, stretches, weekly, type Spot } from "./net.ts";
import { routePage } from "./page.ts";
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

test("beside direct trains that hardly run, a route has the ways with a change that none of them beats", () => {
  // Alpha to Gamma without a change, `long` minutes after Beta, beside changing at Beta: 8:00 to 12:40.
  const ways = (runs: LinesFile["trains"][number][4], long: number) => {
    const all = new Net(towns, [file([["Rail", "Through", [0, 2, 1], [60, 5, long], runs, ""], ["Rail", "Fast", [0, 2], [60], [[420, EVERY, "1"]], ""], ["Rail", "Fast", [2, 1], [200], [[500, EVERY, "21"]], ""]])], "2026-12-30");
    const page = routePage(all, all.spot("alpha-fr")!, all.spot("gamma-at")!, START, 1, "");
    expect(page.pairs).toHaveLength(1);
    return page.ways.map((w) => clock(w.first.leaves, 60));
  };
  expect(ways([[300, EVERY, "7"]], 400)).toEqual(["8:00 AM"]);
  // Leaves later and gets there sooner.
  expect(ways([[430, EVERY, "7"]], 195)).toEqual([]);
  // Two a day are enough by themselves.
  expect(ways([[300, EVERY, "7"], [310, EVERY, "9"]], 400)).toEqual([]);
});

test("one change leaves time to change, and skips what gets there no sooner", () => {
  const ways = net.oneChange(spot("alpha-fr"), spot("gamma-at"), 1);
  expect(ways.map((w) => [clock(w.first.leaves, 60), w.wait, clock(w.then.leaves, 60), w.total])).toEqual([["8:00 AM", 20, "9:20 AM", 280]]);
  // The night train gets in on Monday morning, in time for that day's 9:10.
  expect(net.oneChange(spot("alpha-fr.west"), spot("gamma-at"), 6).map((w) => [w.wait, dayLater(w.then.arrives, 60)])).toEqual([[160, "next day"]]);
  expect(net.oneChange(spot("alpha-fr.west"), spot("gamma-at"), 0)).toEqual([]);
});

test("two halves that set out on different days count once where they are coupled", () => {
  const coupled = new Net(towns, [file([
    // Alpha East on Monday, two nights to Beta; and Alpha West on Tuesday, one night. Together from Beta to Delta.
    ["Rail", "Long", [0, 2, 2], [2880, 10, 60], [[600, 1, "1"]], ""],
    ["Rail", "Long", [1, 1, 2], [1440, 10, 60], [[600, 2, "2"]], ""],
  ])], "2026-12-30");
  const rides = coupled.rides(coupled.spot("beta-fr")!, coupled.spot("delta-fr")!);
  expect(weekly(rides)).toBe(1);
  expect([0, 1, 2, 3, 4, 5, 6].map((d) => coupled.tripsOn(rides, d).length)).toEqual([0, 0, 1, 0, 0, 0, 0]);
});

test("a town between two stations of another can be reached from the first, and left for the second", () => {
  // Alpha East, Beta, Alpha West, Delta, then Beta's train on to Gamma from nowhere else.
  const loop = new Net(towns, [file([["Rail", "Loop", [0, 2, -1, 3], [30, 1, 30, 1, 30], [[420, EVERY, "1"]], ""], ["Rail", "Fast", [4, -1], [50], [[540, EVERY, "2"]], ""]])], "2026-12-30");
  const at = (id: string) => loop.spot(id)!;
  expect(loop.destinations(at("alpha-fr")).map((d) => [d.town.name, d.best])).toEqual([["Beta", 30], ["Delta", 92]]);
  expect(loop.rides(at("alpha-fr"), at("beta-fr")).length).toBe(1);
  expect(loop.rides(at("beta-fr"), at("alpha-fr")).map(({ i, j }) => [i, j])).toEqual([[1, 2]]);
  const [way, ...rest] = loop.oneChange(at("alpha-fr"), at("gamma-at"), 0);
  expect([way!.first.line.stops[way!.first.i]!.name, way!.first.line.stops[way!.first.j]!.town.name, way!.wait, rest.length]).toEqual(["East", "Delta", 28, 0]);
});

test("a train that stops twice in a town goes by the busier station, not the first", () => {
  // Beta, Alpha West on the edge, then Alpha East where more trains call.
  const edge = new Net(towns, [file([["Rail", "Fast", [2, -1, -1], [50, 2, 10], [[420, EVERY, "1"]], ""], ["Rail", "Local", [0, 4], [90], [[600, EVERY, "2"]], ""]])], "2026-12-30");
  const [there] = edge.rides(edge.spot("beta-fr")!, edge.spot("alpha-fr")!);
  expect([there!.line.stops[there!.j]!.name, edge.destinations(edge.spot("beta-fr")!)[0]!.best]).toEqual(["East", 62]);
  // Asked for by name, the edge is still where it stops.
  expect(edge.rides(edge.spot("beta-fr")!, edge.spot("alpha-fr.west")!)[0]!.j).toBe(1);
  expect(edge.oneChange(edge.spot("beta-fr")!, edge.spot("delta-fr")!, 0).map((w) => w.first.line.stops[w.first.j]!.name)).toEqual(["East"]);
});

test("a train that comes back to a station is caught the last time it leaves", () => {
  const back = new Net(towns, [file([["Rail", "Fast", [0, 1, -1, 2], [10, 1, 10, 1, 30], [[420, EVERY, "1"]], ""]])], "2026-12-30");
  expect(back.rides(back.spot("alpha-fr.east")!, back.spot("beta-fr")!).map(({ i, j }) => [i, j])).toEqual([[2, 3]]);
});

test("two companies' trains that leave coupled are one, with both names", () => {
  const pair = new Net(towns, [file([["Rail", "TGV", [0, 2], [60], [[420, EVERY, "1"]], ""], ["Other", "ICE", [0, 2, 2], [60, 5, 60], [[420, 1, "2"]], ""]])], "2026-12-30");
  const rides = pair.rides(pair.spot("alpha-fr")!, pair.spot("beta-fr")!);
  expect([weekly(rides), pair.tripsOn(rides, 0).map((t) => [t.line.kind, t.also]), pair.tripsOn(rides, 1).map((t) => t.also)]).toEqual([7, [["TGV", ["ICE"]]], [[]]]);
});

test("a country whose timetables leave some out is never said to have no train", () => {
  const au = new Net(towns, [file([], { id: "vic", country: "AU" }), file([], { id: "es", country: "ES" }), file([])], "2026-12-30");
  expect(["AU", "ES", "FR", "GB"].map((cc) => [au.complete(cc), au.everyPlace(cc)])).toEqual([[false, false], [false, true], [true, true], [false, false]]);
  // Britain's slow and short trains are left out, so what is here may not be all.
  const row = (id: string, lat: number): TownsFile["towns"][number] => [id, id, "", "GB", [], [["", lat, 0, 0]]];
  const run = (who: string, at: number[], times: number[]): LinesFile["trains"][number] => [who, who, at, times, [[480, EVERY, ""]], ""];
  const gb = new Net({ ...towns, towns: [row("a", 51), row("b", 51.5), row("c", 53), row("d", 55)] }, [file([run("LNER", [0, 1, 1], [40, 5, 60]), run("Northern", [2, 1], [90])], { id: "gb", country: "GB" })], "2026-12-30");
  const [a, b, c, d] = ["a", "b", "c", "d"].map((id) => gb.spot(id)!) as [Spot, Spot, Spot, Spot];
  // Near each other, all of one company, some of one, and no train at all.
  expect([[a, b], [a, c], [c, d], [a, d]].map(([x, y]) => gb.allDirect(x!, y!))).toEqual([false, true, false, false]);
  expect([[a, b], [a, c], [c, d], [a, d], [a]].map((s) => remarks(gb, s, []).length)).toEqual([1, 0, 1, 1, 1]);
  expect(au.gaps("AU").join(" ")).toContain("New South Wales");
});

test("a town whose id gained its region still answers to the short one", () => {
  const two = new Net({ ...towns, towns: [["alpha-north-fr", "Alpha", "North", "FR", [], [["East", 48, 2, 60]]], ...towns.towns.slice(1)] }, [file([["Rail", "Fast", [0, 1], [60], [[420, EVERY, "1"]], ""]])], "2026-12-30");
  expect([two.spot("alpha-fr")?.id, two.spot("alpha-fr.east")?.id, two.spot("alpha-de")]).toEqual(["alpha-north-fr", "alpha-north-fr.east", undefined]);
});

test("a map draws each stretch once", () => {
  expect(stretches(net.destinations(spot("alpha-fr")).flatMap((d) => d.rides)).length).toBe(3);
});

test("a file too old to trust is left out, unless nobody updates it", () => {
  const later = new Net(towns, [file([["Rail", "Fast", [0, 2], [60], [[420, EVERY, "1"]], ""]]), file([["Alp", "EC", [2, 1], [200], [[500, EVERY, ""]], ""]], { id: "kr", country: "KR", asOf: "2026-11-01" })], "2027-03-01");
  expect(later.spot("alpha-fr")).toBeUndefined();
  expect([...later.companies.keys()]).toEqual(["alp"]);
  expect([...later.stale]).toEqual(["FR"]);
  expect(remarks(later, [later.spot("beta-fr")!], [])[0]!.title).toBe("Our timetable for France is out of date.");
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
  expect(find("rail")[0]).toBe("company Rail, 1 route");
  expect(find("alfa")[0]).toBe("city Alpha, 2 places");
  expect(find("alpha west")[0]).toBe("station Alpha West, 1 place");
  expect(find("omega")[0]).toBe("city Delta, 0 places");
  for (const text of ["alpha to beta", "from alpha to beta", "alpha-beta", "alpha beta", "beta from alpha", "trains to beta from alpha", "Alpha → Beta"]) expect(find(text)[0], text).toBe("route Alpha to Beta, 9 a week");
  expect(find("gamma", { ...START, from: "alpha-fr" })[0]).toBe("route Alpha to Gamma, None that we have");
  // Austria's own timetable isn't here, so a number would mislead.
  expect(find("beta to gamma")[0]).toBe("route Beta to Gamma, Direct");
  expect(find("rail alpha")[0]).toBe("company Rail from Alpha, 2 places");
});

test("a company's trains make routes, named by the railway or by their ends", () => {
  // Amtrak's kinds are names. This one splits at Beta for Gamma and Delta, and each half has a line of its own.
  const us = new Net(towns, [file([
    ["Amtrak", "Builder", [0, 2, 1], [60, 5, 200], [[420, EVERY, "7"]], ""], ["Amtrak", "Builder", [0, 2, 2], [60, 5, 90], [[420, EVERY, "27"]], ""], ["Amtrak", "Builder", [3, -1, -2], [200, 5, 60], [[420, 3, "8"]], ""],
    // Elsewhere the ends name it, a shorter train on the way is part of it, and one that passes Beta by adds no line of its own.
    ["Rail", "Fast", [0, 2, 2], [60, 5, 60], [[420, EVERY, "1"], [600, EVERY, "3"]], ""], ["Rail", "Fast", [0, 2], [60], [[500, 1, "5"]], ""], ["Rail", "Fast", [4, -4], [110], [[900, EVERY, "2"]], ""],
  ])], "2026-12-30");
  const [builder, ...none] = servicesOf(us, "amtrak");
  expect([builder!.id, builder!.name, builder!.n, builder!.ends.map((t) => t.name), builder!.also.map((t) => t.name), none.length]).toEqual(["builder", "Builder", 7, ["Alpha", "Gamma"], ["Delta"], 0]);
  expect(builder!.ways.map((w) => w.length)).toEqual([2, 1]);
  const [fast, ...rest] = servicesOf(us, "rail");
  expect([fast!.id, fast!.name, fast!.kind, fast!.n, fast!.best, rest.length]).toEqual(["fast-alpha-delta", "Alpha to Delta", "Fast", 14, 110, 0]);
  expect([fast!.total, fast!.through]).toEqual([15, 14]);
  expect(fast!.track.map((ends) => ends.map((s) => s.label))).toEqual([["Alpha East", "Beta"], ["Beta", "Delta"]]);
  expect(fast!.fast.map((ends) => ends.map((s) => s.label))).toEqual([["Delta", "Alpha East"]]);
  expect(servicesAt(us, us.spot("beta-fr")!).map((s) => [s.service.name, s.n])).toEqual([["Alpha to Delta", 15], ["Builder", 7]]);
  expect(servicesAt(us, us.spot("gamma-at")!).map((s) => s.service.name)).toEqual(["Builder"]);
  // The ones with a name lead a town's list.
  expect(namedAt(us, us.spot("beta-fr")!).map((s) => [s.service.name, s.n])).toEqual([["Builder", 7]]);
  expect(searchTrains(us, buildTrainIndex(us), "build", START)[0]).toMatchObject({ kind: "train", title: "Builder", sub: "Amtrak, Alpha to Gamma", right: "1 a day", go: { company: "amtrak", line: "builder" } });
});

test("a branch isn't put into a route that only one odd train ties it to", () => {
  // Alpha to Delta has one train a week by way of Beta. Alpha to Beta is still a route.
  const rail = new Net(towns, [file([
    ["Rail", "", [0, 4], [100], [[420, EVERY, "1"], [600, EVERY, "3"]], ""], ["Rail", "", [0, 2, 2], [60, 5, 60], [[800, 1, "5"]], ""], ["Rail", "", [0, 2], [60], [[500, EVERY, "7"]], ""],
  ])], "2026-12-30");
  expect(servicesOf(rail, "rail").map((s) => [s.name, s.n, s.oneWay])).toEqual([["Alpha to Delta", 15, true], ["Alpha to Beta", 7, true]]);
});

test("a very long paste doesn't hang the page", () => {
  const from = performance.now();
  searchTrains(net, buildTrainIndex(net), " from".repeat(2000), START);
  expect(performance.now() - from).toBeLessThan(500);
});

test("addresses come back as they were", () => {
  for (const url of ["?train", "?train=paris-fr", "?train=paris-fr.gare-du-nord", "?train=paris-fr~lyon-fr&day=sun", "?rail=amtrak", "?train=paris-fr&rail=sncf&chain=hyatt", "?train=paris-fr&by=station", "?train=paris-fr&by=route", "?rail=amtrak&by=place", "?rail=amtrak&line=coast-starlight&back&day=sun"]) expect(writeTrains(readTrains(url))).toBe(url);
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
  // Each credit reads whole, with no address cut out of a sentence.
  for (const f of real.feeds) expect(credit([f]), f.id).toMatch(/^(?!.*(?:https?:|from$)).{3,}$/);
  // Every name in the search leads to a page.
  expect(buildTrainIndex(real).every((e) => e.company || e.spot || e.service)).toBe(true);
  expect(real.covered.size).toBeGreaterThanOrEqual(23);
  const [paris, lyon] = [real.spot("paris-fr")!, real.spot("lyon-fr")!];
  expect(paris.stations.map((s) => s.name)).toContain("Gare de Lyon");
  expect(weekly(real.rides(paris, lyon))).toBeGreaterThan(150);
  // What a page says a week is what its days add up to. One town in twelve, and Tucson, where two coupled trains come from two days.
  for (const from of [real.spot("tucson-us")!, ...[...real.towns.keys()].filter((_, i) => i % 12 === 0).map((id) => real.spot(id)!)]) {
    for (const d of real.destinations(from)) {
      const rides = real.rides(from, real.spot(d.town.id)!);
      expect([d.n, rides.length], `${from.id} ${d.town.id}`).toEqual([[0, 1, 2, 3, 4, 5, 6].reduce((n, day) => n + real.tripsOn(rides, day).length, 0), d.rides.length]);
    }
  }
  expect([["london-gb", "edinburgh-gb"], ["london-gb", "manchester-gb"], ["leeds-gb", "carlisle-gb"], ["london-gb", "peterborough-gb"], ["gloucester-gb", "plymouth-gb"]].map(([x, y]) => real.allDirect(real.spot(x!)!, real.spot(y!)!))).toEqual([true, true, false, false, false]);
  expect(real.rides(real.spot("los-angeles-us")!, real.spot("burbank-us")!).length).toBeGreaterThan(0);
  // Every train is in one route, and each route's address is its own.
  for (const id of real.companies.keys()) {
    const services = servicesOf(real, id);
    expect(services.reduce((n, s) => n + s.lines.length, 0), id).toBe(real.lines.filter((l) => l.company.id === id).length);
    expect(new Set(services.map((s) => s.id)).size, id).toBe(services.length);
  }
  expect(servicesOf(real, "amtrak").map((s) => s.name)).toEqual(expect.arrayContaining(["Coast Starlight", "Empire Builder", "California Zephyr", "Acela"]));
  expect(servicesOf(real, "via-rail").map((s) => s.name)).toEqual(expect.arrayContaining(["The Canadian", "The Ocean"]));
  // Half of Avanti's Manchester trains don't go by way of Birmingham, so Birmingham is a route of its own.
  const manchester = servicesOf(real, "avanti-west-coast").find((s) => s.name === "London to Manchester")!;
  expect(servicesOf(real, "avanti-west-coast").map((s) => s.name)).toEqual(expect.arrayContaining(["London to Birmingham"]));
  expect(manchester.through / manchester.total).toBeGreaterThan(0.5);
  expect(servicesOf(real, "via-rail").map((s) => s.name)).toContain("Maple Leaf");
  expect(servicesOf(real, "amtrak").find((s) => s.id === "amtrak-cascades")!.endNames).toEqual(["Portland", "Vancouver, Canada"]);
  // What a search looks through has every route with a name, whichever companies it skips.
  expect(namedServices(real).length).toBe([...real.companies.keys()].flatMap((id) => servicesOf(real, id)).filter((s) => s.named).length);
  // Both ends of the scale: next door, and three nights.
  expect(Math.max(...real.lines.map((l) => l.arrives.at(-1)!))).toBeLessThan(6 * 1440);
  expect(real.lines.every((l) => l.arrives.every((t, i) => l.leaves[i]! >= t && (!i || t >= l.leaves[i - 1]!)))).toBe(true);
// It reads every timetable, which is slow on a small machine.
}, 30_000);
