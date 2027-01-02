import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { Climate, type ClimateFile } from "../../shared/climate.ts";
import { FORMAT, openPack, writePack, type AppIndex, type Kind } from "../../shared/pack.ts";
import { Data } from "../../web/src/data.ts";
import type { LinesFile, TownsFile } from "../../shared/packed.ts";
import { Extra } from "../../web/src/flights/explore.ts";
import { Net } from "../../web/src/flights/net.ts";
import { Net as Trains } from "../../web/src/trains/net.ts";
import { companyPage, lostOf, lostPage, placePage, servicePage } from "../../web/src/trains/page.ts";
import { buildTrainIndex, offersFor } from "../../web/src/trains/search.ts";
import { servicesOf } from "../../web/src/trains/service.ts";
import { START } from "../../web/src/trains/view.ts";
import { remarks } from "../../web/src/trains/words.ts";
import { appFiles, committed, flightsForApp } from "./app.ts";
import { NOT_IN_APP } from "./trains.ts";

const reader = (body: Uint8Array) => openPack((from, length) => body.subarray(from, from + length));

test("each file comes back out as it went in", () => {
  const files = new Map([["places.json", "{\"a\":\"Curaçao シエーナ\"}"], ["it.json", "[1,2]"], ["empty.json", ""]]);
  const body = writePack("abc", "2026-12-29", files);
  const pack = reader(body);
  expect([pack.version, pack.built, pack.size]).toEqual(["abc", "2026-12-29", body.length]);
  for (const [name, text] of files) expect(pack.read(name)).toBe(text);
  expect(pack.read("fr.json")).toBeNull();
});

test("a file that isn't a pack, or is of a later format, is refused", () => {
  expect(() => reader(new TextEncoder().encode("<!doctype html><html></html>"))).toThrow();
  expect(() => reader(new Uint8Array())).toThrow();
  const later = new TextDecoder().decode(writePack("abc", "2026-12-29", new Map())).replace(`"format":${FORMAT}`, `"format":${FORMAT + 1}`);
  expect(() => reader(new TextEncoder().encode(later))).toThrow(`format ${FORMAT + 1}`);
});

const { sets, served, index } = (() => {
  const sets = committed();
  const served = appFiles(sets);
  return { sets, served, index: JSON.parse(served.get("data/app.json") as string) as AppIndex };
})();
const open = (kind: Kind) => {
  const { path, md5, version, built } = index[kind]!;
  const body = served.get(path.slice(1)) as Uint8Array;
  expect(createHash("md5").update(body).digest("hex")).toBe(md5);
  const pack = reader(body);
  expect([pack.version, pack.built]).toEqual([version, built]);
  return pack;
};

test("the app can load places and hotels from what the site serves", async () => {
  const pack = open("hotels");
  const data = await Data.load(async (name) => JSON.parse(pack.read(name)!));
  const tuscany = data.place("tuscany-it")!;
  expect(await data.hotelsIn(tuscany)).toHaveLength(tuscany.count);
});

test("and what Explore asks of flights: times, alliances and typical weather", () => {
  const pack = open("flights");
  const routes = JSON.parse(pack.read("routes.json")!);
  const extra = new Extra(routes, JSON.parse(pack.read("filters.json")!));
  expect([extra.times, extra.alliances]).toEqual([true, true]);
  const climate = JSON.parse(pack.read("climate.json")!) as ClimateFile;
  expect(new Climate(climate).there).toBe(true);
  // An app that has these flights hears of new weather too, since the version says both.
  expect(pack.version).toBe(sets.flights!.version);
  expect(flightsForApp({ version: "a", files: new Map() })!.version).toMatch(/^a-climate-/);
  expect(flightsForApp({ version: "a", files: new Map() }, "/nowhere")!.version).toBe("a");
  expect(flightsForApp(null)).toBeNull();
});

test("and flights", () => {
  const pack = open("flights");
  const [routes, airports, near] = ["routes.json", "airports.json", "near.json"].map((name) => JSON.parse(pack.read(name)!));
  const net = new Net(routes, airports, near);
  expect(pack.built).toBe(net.to);
  expect(net.destinations(net.spot("SFO")!).length).toBeGreaterThan(50);
});

test("and trains, but not those of a source that states no license", () => {
  const pack = open("trains");
  const towns = JSON.parse(pack.read("towns.json")!) as TownsFile;
  const files = pack.names.filter((name) => name !== "towns.json" && name !== "credits.json").map((name) => JSON.parse(pack.read(name)!) as LinesFile);
  const net = new Trains(towns, files, pack.built);
  expect(net.destinations(net.spot("paris-fr")!).length).toBeGreaterThan(50);
  for (const id of NOT_IN_APP) {
    expect(files.map((f) => f.id)).not.toContain(id);
    expect(net.lines.some((l) => l.feeds.some((f) => f.id === id))).toBe(false);
  }
  expect([...net.companies.keys()]).not.toContain("italo");
  expect([...net.companies.keys()]).not.toContain("brightline");
  expect(pack.read("credits.json")).not.toMatch(/Brightline|Italo|"IT"|"GR"/);
  // Florida has Amtrak too, so it says that some are missing rather than that none run.
  const [miami, orlando] = [net.spot("miami-us")!, net.spot("orlando-us")!];
  expect(net.allDirect(miami, orlando)).toBe(false);
  expect(remarks(net, [miami, orlando], []).map((r) => r.title)).toContain("Brightline trains aren't included.");
});

test("what is missing without those is said, never that there are no trains", async () => {
  const pack = open("trains");
  const net = new Trains(JSON.parse(pack.read("towns.json")!) as TownsFile, pack.names.filter((name) => name !== "towns.json" && name !== "credits.json").map((name) => JSON.parse(pack.read(name)!) as LinesFile), pack.built);
  const hotels = open("hotels");
  const data = await Data.load(async (name) => JSON.parse(hotels.read(name)!));
  // Only Brightline stops in these two.
  const index = buildTrainIndex(net);
  for (const name of ["Boca Raton", "Aventura"]) {
    const place = data.places.find((p) => p.name === name && p.where.startsWith("Florida"))!;
    const lost = lostOf(net, place)!;
    expect(lost.whole).toBe(false);
    expect(lostPage(net, lost).title).toBe(`We can't show trains from ${name} yet`);
    expect(lostPage(net, lost).note.title).toBe("Brightline trains aren't included.");
    expect(offersFor(net, index, name, START, () => [place]).find((h) => h.kind === "missing")!.right).toBe("No train data yet");
  }
  const ITALY = "Some trains to and from Italy are missing.";
  const [zurich, frankfurt, lugano, bern] = ["zurich-ch", "frankfurt-de", "lugano-ch", "bern-ch"].map((id) => net.spot(id)!);
  for (const spot of [zurich!, frankfurt!, net.spot("lyon-fr")!, net.spot("lucerne-ch")!]) expect(placePage(net, spot, START).remarks.map((r) => r.title)).toContain(ITALY);
  expect(placePage(net, net.spot("berlin-de")!, START).remarks.map((r) => r.title)).not.toContain(ITALY);
  // The train between these two goes on to Milan, and isn't whole without Italy's half.
  expect(net.allDirect(frankfurt!, lugano!)).toBe(false);
  expect(remarks(net, [frankfurt!, lugano!], []).map((r) => r.title)).toContain(ITALY);
  expect(net.allDirect(zurich!, bern!)).toBe(true);
  const border = servicesOf(net, "sbb").find((s) => s.ends.some((t) => t.name === "Chiasso"))!;
  expect(servicePage(net, border, START, 0, "").remarks.filter((r) => r.title === ITALY)).toHaveLength(1);
  const trenitalia = companyPage(net, "trenitalia", START);
  expect([trenitalia.title, trenitalia.remarks[0]!.title]).toEqual(["Some of the routes of Trenitalia", "Trenitalia's trains in Italy aren't included."]);
});

test("a site built without flights says nothing about them, and still has the hotels", () => {
  const less = JSON.parse(appFiles({ ...sets, flights: null }).get("data/app.json") as string) as AppIndex;
  expect(less.flights).toBeUndefined();
  expect(less.hotels).toEqual(index.hotels);
});
