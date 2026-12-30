import { expect, test, vi } from "vitest";
import { keep, look, MINUTE, renews, type Fix, type Phone, type Where } from "./position.ts";

const NOW = 100 * MINUTE;
const fix = (ago = 0, accuracy = 20): Fix => ({ lat: 48.9, lon: 2.3, accuracy, at: NOW - ago * MINUTE });
const phone = (over: Partial<Phone> = {}) => ({
  on: async () => true,
  allowed: vi.fn(async () => ({ yes: true, ask: false })),
  request: vi.fn(async () => ({ yes: true, ask: false })),
  last: vi.fn(async (): Promise<Fix | null> => null),
  current: vi.fn(async () => fix()),
  now: () => NOW,
  ...over,
});
const here = (over = {}): Where => ({ state: "here", at: { lat: 48.9, lon: 2.3 }, rough: false, old: false, ...over });

test("only a tap brings up Apple's question", async () => {
  const lapsed = phone({ allowed: async () => ({ yes: false, ask: true }) });
  expect(await look(lapsed, "renew")).toEqual({ state: "refused", ask: true });
  expect(lapsed.request).not.toHaveBeenCalled();
  for (const how of ["first", "again"] as const) expect(await look(lapsed, how)).toEqual(here());
  expect(lapsed.request).toHaveBeenCalledTimes(2);
});

test("says why there is no position", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(await look(phone({ on: async () => false }), "first")).toEqual({ state: "off" });
  expect(await look(phone({ request: async () => ({ yes: false, ask: false }) }), "first")).toEqual({ state: "refused", ask: false });
  expect(await look(phone({ current: async () => { throw new Error("no signal"); } }), "first")).toEqual({ state: "failed" });
  expect(await look(phone({ on: async () => { throw new Error("broken"); } }), "first")).toEqual({ state: "failed" });
});

test("takes a recent position at once, except when asked to look again", async () => {
  const recent = phone({ last: async () => fix(1) });
  expect(await look(recent, "first")).toEqual(here());
  expect(recent.current).not.toHaveBeenCalled();
  await look(recent, "again");
  expect(recent.current).toHaveBeenCalledOnce();
});

test("falls back on an older position and says so, and on a rough one", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const last = async (maxAge: number) => (maxAge >= 40 * MINUTE ? fix(40) : null);
  expect(await look(phone({ last, current: async () => { throw new Error("no signal"); } }), "first")).toEqual(here({ old: true }));
  expect(await look(phone({ current: async () => fix(0, 5000) }), "first")).toEqual(here({ rough: true }));
});

test("keeps the list when a position can't be renewed", () => {
  expect(keep(here(), { state: "refused", ask: true })).toEqual(here({ old: true }));
  expect(keep(here(), here({ rough: true }))).toEqual(here({ rough: true }));
  expect(keep({ state: "refused", ask: false }, here())).toEqual(here());
});

test("looks again back from Settings, or after ten minutes", () => {
  expect(renews({ state: "refused", ask: false }, NOW, NOW)).toBe(true);
  expect(renews(here(), NOW - 9 * MINUTE, NOW)).toBe(false);
  expect(renews(here(), NOW - 11 * MINUTE, NOW)).toBe(true);
  // Still on the first look.
  expect(renews({ state: "looking" }, 0, NOW)).toBe(false);
});
