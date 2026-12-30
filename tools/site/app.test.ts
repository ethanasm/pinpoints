import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { openPack, writePack, type AppIndex } from "../../shared/pack.ts";
import { Data } from "../../web/src/data.ts";
import { appFiles } from "./app.ts";
import { packCommitted } from "./pack.ts";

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

test("the app can load places and hotels from what the site serves", async () => {
  const served = appFiles(packCommitted());
  const { hotels } = JSON.parse(served.get("data/app.json") as string) as AppIndex;
  const body = served.get(hotels.path.slice(1)) as Uint8Array;
  expect(createHash("md5").update(body).digest("hex")).toBe(hotels.md5);
  const pack = reader(body);
  expect([pack.version, pack.built]).toEqual([hotels.version, hotels.built]);
  const data = await Data.load(async (name) => JSON.parse(pack.read(name)!));
  const tuscany = data.place("tuscany-it")!;
  expect(await data.hotelsIn(tuscany)).toHaveLength(tuscany.count);
});
