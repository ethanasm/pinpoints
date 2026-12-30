import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { openPack, writePack, type AppIndex, type Kind } from "../../shared/pack.ts";
import { Data } from "../../web/src/data.ts";
import type { LinesFile, TownsFile } from "../../shared/packed.ts";
import { Net } from "../../web/src/flights/net.ts";
import { Net as Trains } from "../../web/src/trains/net.ts";
import { remarks } from "../../web/src/trains/words.ts";
import { appFiles, committed } from "./app.ts";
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
  const later = new TextDecoder().decode(writePack("abc", "2026-12-29", new Map())).replace('"format":1', '"format":2');
  expect(() => reader(new TextEncoder().encode(later))).toThrow("format 2");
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

test("a site built without flights says nothing about them, and still has the hotels", () => {
  const less = JSON.parse(appFiles({ ...sets, flights: null }).get("data/app.json") as string) as AppIndex;
  expect(less.flights).toBeUndefined();
  expect(less.hotels).toEqual(index.hotels);
});
