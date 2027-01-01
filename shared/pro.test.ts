import { expect, it } from "vitest";
import { freeOf, needsPro, shownOf } from "./pro.ts";

const SFO = { code: "SFO" };
const BOS = { code: "BOS" };

it("leaves one thing at a time free", () => {
  for (const asked of [{}, { from: [SFO] }, { from: [SFO], chains: ["hyatt"] }, { chains: [] }, { from: [SFO], chains: ["hyatt"], airline: "UAL" }, { from: [SFO], month: 4, warm: false, dry: false }]) {
    expect(needsPro(asked), JSON.stringify(asked)).toEqual([]);
  }
  // The same one twice is still one.
  expect(needsPro({ from: [SFO, { ...SFO }], chains: ["hyatt", "hyatt"] })).toEqual([]);
});

it("leaves the Hotels map free with any number of programs, and its links as they are", () => {
  for (const asked of [{ chains: ["hyatt", "marriott"] }, { from: [], chains: ["hyatt", "marriott", "hilton"] }]) {
    expect(needsPro(asked)).toEqual([]);
    expect(freeOf(asked)).toEqual(asked);
    expect(shownOf([1, 2, 3, 4], asked, false)).toEqual({ shown: [1, 2, 3, 4], more: 0 });
  }
});

it("names each part that needs Pro", () => {
  expect(needsPro({ from: [SFO], chains: ["hyatt", "marriott"] })).toEqual(["programs"]);
  expect(needsPro({ from: [SFO, BOS] })).toEqual(["places"]);
  expect(needsPro({ alliance: "STAR_ALLIANCE" })).toEqual(["alliance"]);
  expect(needsPro({ most: 360 })).toEqual(["time"]);
  // A limit of nothing is still a limit.
  expect(needsPro({ most: 0 })).toEqual(["time"]);
  expect(needsPro({ warm: true })).toEqual(["weather"]);
  expect(needsPro({ dry: true })).toEqual(["weather"]);
  expect(needsPro({ from: [SFO, BOS], chains: ["hyatt", "marriott"], alliance: "STAR_ALLIANCE", most: 360, warm: true, dry: true })).toEqual(["programs", "places", "alliance", "time", "weather"]);
});

it("goes back to a free search, and keeps the first place, the first program and what was free", () => {
  const asked = { from: [SFO, BOS], chains: ["hyatt", "marriott"], airline: "UAL", alliance: "STAR_ALLIANCE", most: 360, month: 4, warm: true, dry: true };
  expect(freeOf(asked)).toEqual({ from: [SFO], chains: ["hyatt"], airline: "UAL", month: 4 });
  expect(needsPro(freeOf(asked))).toEqual([]);
  expect(asked.from).toHaveLength(2);
  expect(freeOf({})).toEqual({});
});

it("shows three real matches of a Pro search, and says how many more there are", () => {
  const all = Array.from({ length: 18 }, (_, i) => i);
  const asked = { most: 360 };
  for (const [n, shown, more] of [[0, 0, 0], [1, 1, 0], [2, 2, 0], [3, 3, 0], [4, 3, 1], [18, 3, 15]] as const) {
    const answer = shownOf(all.slice(0, n), asked, false);
    expect([answer.shown, answer.more], String(n)).toEqual([all.slice(0, shown), more]);
    expect(shownOf(all.slice(0, n), asked, true)).toEqual({ shown: all.slice(0, n), more: 0 });
  }
  expect(shownOf(all, { from: [SFO], chains: ["hyatt"] }, false)).toEqual({ shown: all, more: 0 });
});
