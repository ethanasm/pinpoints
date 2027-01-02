import { expect, test } from "vitest";
import type { Hotel } from "../../web/src/data.ts";
import { hotelItem, readSaved, writeSaved } from "../../web/src/saved.ts";
import { listOf, listParam, readList, writeList } from "./list.ts";

const MIDWAY = "near:MDW,41.786,-87.752,64.4";
const hotel = { id: "hyatt:chimd", name: "Hyatt Place Chicago Midway", chain: "hyatt", brand: "Hyatt Place", brandKey: "hyatt/Hyatt Place", lat: 41.77, lon: -87.74 } as Hotel;
const ticked = (chains: string[] = [], brands: string[] = []) => ({ chains: new Set(chains), brands: new Set(brands) }) as Parameters<typeof writeList>[1];

test("a list is its airport with its own programs and brands, and reads back as it was", () => {
  for (const filters of [ticked(), ticked(["hyatt", "ihg"]), ticked(["hyatt"], ["hyatt/Hyatt Place"])]) expect(readList(writeList(MIDWAY, filters))).toEqual({ id: MIDWAY, filters });
  // Two screens of the same airport stay apart.
  expect(writeList(MIDWAY, ticked(["hyatt"]))).not.toBe(writeList(MIDWAY, ticked(["marriott"])));
  expect(readList("")).toEqual({ id: "", filters: ticked() });
});

test("a brand with a sign in its name survives the way to its screen", () => {
  const filters = ticked(["accor"], ["accor/JO&JOE", "accor/Mövenpick"]);
  expect(readList(decodeURIComponent(listParam(writeList(MIDWAY, filters)).list))).toEqual({ id: MIDWAY, filters });
});

test("a saved hotel opens in the list it was saved from, also after the app was closed", () => {
  const list = writeList(MIDWAY, ticked(["hyatt"]));
  const [saved] = readSaved(writeSaved([{ ...hotelItem(hotel, list), when: 1 }]))!;
  for (const now of [hotel, undefined]) expect(listOf(saved!, now)).toEqual({ list, code: "MDW" });
});

test("its programs give way when they would hide it now", () => {
  const item = hotelItem(hotel, writeList(MIDWAY, ticked(["hyatt"], ["hyatt/Old Name"])));
  expect(listOf(item, hotel)).toEqual({ list: writeList(MIDWAY, ticked()), code: "MDW" });
});

test("one saved elsewhere, or that turned out to be somewhere else, has no such list", () => {
  expect(listOf(hotelItem(hotel), hotel)).toBeUndefined();
  expect(listOf(hotelItem(hotel, "?in=maui-hi"), hotel)).toBeUndefined();
  expect(listOf(hotelItem(hotel, writeList(MIDWAY, ticked())), { ...hotel, lat: 34, lon: -118 })).toBeUndefined();
});
