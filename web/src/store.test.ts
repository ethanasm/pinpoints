// The store itself, with a pretend page around it: what the list does while the map is moved.
import { beforeEach, expect, test, vi } from "vitest";
import type { Hotel } from "./data.ts";

const row = (id: string, lat: number, lon: number, places: number[]) => [id, 0, id, "", "Italy", lat, lon, "", "2026-12-12", 0, places];
const FILES: Record<string, unknown> = {
  "places.json": { built: "2026-12-28", shards: ["it", "us"], boxes: [[7, 36, 19, 47], [-160, 18, -66, 49]], places: [["tuscany", "Tuscany", "Italy", 1, [], 0, 2, [0]], ["maui", "Maui", "Hawaii", 1, [], 0, 1, [1]]] },
  "it.json": { brands: ["Conrad"], hotels: [row("hilton:siena", 43.3, 11.3, [0]), row("hilton:pisa", 43.7, 10.4, [0]), row("hyatt:rome", 41.9, 12.5, [])] },
  "us.json": { brands: ["Conrad"], hotels: [row("hilton:maui", 20.8, -156.4, [1])] },
};
/** Around Siena and Rome, and around Rome alone. */
const SIENA: [number, number, number, number] = [11, 41, 13, 44];
const ROME: [number, number, number, number] = [12, 41, 13, 42];

let store: typeof import("./store.ts");
/** Answers to downloads wait here when a test holds them. */
let held: Promise<void> | null = null;
const page = { search: "", events: {} as Record<string, () => void> };
const settled = () => vi.waitFor(() => { for (const id of store.getState().places) if (!Array.isArray(store.getState().hotels[id])) throw new Error("still loading"); });

async function open(search: string): Promise<void> {
  page.search = search;
  store.start(() => {});
  await vi.waitFor(() => { if (typeof store.getState().data === "string") throw new Error("still loading"); });
  await settled();
}
const shown = () => store.shownHotels().map((h) => h.id).sort();
const find = (id: string) => (store.allHotels().find((h) => h.id === id) as Hotel);

beforeEach(async () => {
  vi.resetModules();
  held = null;
  page.events = {};
  const go = (_: unknown, __: string, url: string) => { page.search = url === "/" ? "" : url; };
  vi.stubGlobal("__DATA__", "/data/x");
  vi.stubGlobal("__FEATURED__", []);
  vi.stubGlobal("__FLIGHTS__", "");
  vi.stubGlobal("__TRAINS__", "");
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener: (name: string, work: () => void) => { page.events[name] = work; } });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem() {} });
  vi.stubGlobal("location", { get search() { return page.search; } });
  vi.stubGlobal("history", { pushState: go, replaceState: go });
  vi.stubGlobal("fetch", async (url: string) => { await held; return { ok: true, json: async () => FILES[url.split("/").at(-1)!] }; });
  store = await import("./store.ts");
});

test("the list follows the map, and goes back to the place", async () => {
  await open("?in=tuscany");
  expect(shown()).toEqual(["hilton:pisa", "hilton:siena"]);
  store.followMap(SIENA);
  await vi.waitFor(() => expect(shown()).toEqual(["hilton:siena", "hyatt:rome"]));
  expect(store.getState()).toMatchObject({ followed: true, was: "tuscany" });
  expect(page.search).toBe("?in=@11,41,13,44");
  // Moving on keeps the place to go back to, and only the newest part of the map.
  store.followMap(ROME);
  await vi.waitFor(() => expect(shown()).toEqual(["hyatt:rome"]));
  expect(Object.keys(store.getState().hotels).sort()).toEqual(["@12,41,13,42", "tuscany"]);
  store.backToPlace();
  expect(shown()).toEqual(["hilton:pisa", "hilton:siena"]);
  expect(store.getState()).toMatchObject({ followed: false, was: "", places: ["tuscany"] });
  expect(page.search).toBe("?in=tuscany");
});

test("a view of too much of the world isn't listed, until the map comes closer", async () => {
  await open("?in=tuscany");
  store.followMap([-60, 0, 60, 60]);
  expect(store.getState().far).toBe(true);
  expect(shown()).toEqual(["hilton:pisa", "hilton:siena"]);
  store.followMap(ROME);
  await vi.waitFor(() => expect(shown()).toEqual(["hyatt:rome"]));
  expect(store.getState().far).toBe(false);
});

test("a slow answer to an old move, or after going elsewhere, is dropped", async () => {
  await open("?in=tuscany~maui");
  store.showPlace("maui");
  store.followMap(ROME);
  store.showPlace("tuscany");
  await new Promise((done) => setTimeout(done, 10));
  expect(store.getState()).toMatchObject({ active: "tuscany", places: ["tuscany", "maui"], followed: false });
  // The same place picked again counts as going elsewhere too.
  store.followMap(ROME);
  store.showPlace("tuscany");
  await new Promise((done) => setTimeout(done, 10));
  expect(store.getState().active).toBe("tuscany");
});

test("an answer, or a failure, that comes after Back changes nothing", async () => {
  for (const fails of [false, true]) {
    await open("?in=tuscany");
    let release = () => {};
    held = new Promise((done) => { release = done; });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    if (fails) vi.stubGlobal("fetch", async () => { await held; throw new Error("offline"); });
    store.followMap([-157, 20, -156, 21]);
    page.events["popstate"]!();
    release();
    await new Promise((done) => setTimeout(done, 10));
    expect(shown()).toEqual(["hilton:pisa", "hilton:siena"]);
    expect(store.getState()).toMatchObject({ places: ["tuscany"], followed: false, was: "", stuck: null });
    expect(page.search).toBe("?in=tuscany");
    warn.mockRestore();
    vi.resetModules();
    store = await import("./store.ts");
  }
});

test("the place that was left keeps its spot among the others", async () => {
  await open("?in=tuscany~maui");
  store.followMap(ROME);
  await vi.waitFor(() => expect(store.getState().followed).toBe(true));
  store.showPlace("maui");
  expect(store.getState().places).toEqual(["tuscany", "maui"]);
  store.followMap(ROME);
  await vi.waitFor(() => expect(store.getState().followed).toBe(true));
  // A place added now goes beside both.
  store.dropPlace("tuscany");
  store.openSearch(true);
  store.addPlace("tuscany");
  expect(store.getState().places).toEqual(["maui", "tuscany"]);
});

test("an open hotel stays open when the map leaves it behind, unless the filters hide it", async () => {
  await open("?in=tuscany");
  store.openHotel(find("hilton:pisa"));
  store.followMap(ROME);
  await vi.waitFor(() => expect(store.getState().followed).toBe(true));
  expect(store.selected()?.id).toBe("hilton:pisa");
  expect(page.search).toContain("hotel=hilton:pisa");
  store.setFilters({ chains: new Set(["hyatt"]), brands: new Set() });
  expect(store.selected()).toBeUndefined();
  expect(shown()).toEqual(["hyatt:rome"]);
});

test("a place picked in the search takes the place of the one on show, or goes beside it", async () => {
  await open("?in=tuscany");
  store.addPlace("maui");
  await settled();
  expect(store.getState().places).toEqual(["maui"]);
  store.openSearch(true);
  store.addPlace("tuscany");
  await settled();
  expect(store.getState()).toMatchObject({ places: ["maui", "tuscany"], active: "tuscany", adding: false });
});

test("the chosen color theme persists across reloads and survives storage errors", async () => {
  const saved = new Map<string, string>();
  const storage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
  let dark = true;
  let onDark = () => {};
  const stubDark = () => {
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", {
      matchMedia: (q: string) => ({ get matches() { return q.includes("dark") ? dark : false; }, addEventListener: (_: string, fn: () => void) => { if (q.includes("dark")) onDark = fn; } }),
      addEventListener: (name: string, work: () => void) => { page.events[name] = work; },
    });
  };

  // Without a saved choice (or with an invalid one), the theme follows the computer.
  saved.set("pinpoints-theme", "sepia");
  vi.resetModules();
  stubDark();
  store = await import("./store.ts");
  store.start(() => {});
  expect(store.getState().theme).toBe("dark");
  dark = false;
  onDark();
  expect(store.getState().theme).toBe("light");

  // Switching saves the choice and keeps it on reload even when the computer is dark.
  dark = true;
  store.setTheme("light");
  expect(saved.get("pinpoints-theme")).toBe("light");
  vi.resetModules();
  stubDark();
  store = await import("./store.ts");
  store.start(() => {});
  expect(store.getState().theme).toBe("light");
  // OS changes do not override an explicit choice.
  dark = true;
  onDark();
  expect(store.getState().theme).toBe("light");

  // A choice made in another tab is taken over here.
  saved.set("pinpoints-theme", "dark");
  (page.events.storage as unknown as (event: { key: string }) => void)({ key: "pinpoints-theme" });
  expect(store.getState().theme).toBe("dark");

  // Blocked storage falls back without throwing.
  store.setTheme("light");
  vi.stubGlobal("localStorage", { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } });
  expect(() => store.setTheme("dark")).not.toThrow();
  expect(store.getState().theme).toBe("dark");
});
