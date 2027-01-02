import { expect, test } from "vitest";
import { coverOf, hang, isPhone, navHeight, noteHeight, sheetHeight, startGlobe, type Size } from "./layout.ts";

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const size = (width: number, height: number, safe = NONE): Size => ({ width, height, safe });

test("a phone's list has three heights, and the map stays in sight under all but the last", () => {
  for (const s of [size(390, 844), size(360, 640), size(320, 568)]) {
    const [peek, half, full] = (["peek", "half", "full"] as const).map((sheet) => sheetHeight(sheet, s));
    expect(peek).toBeLessThan(half!);
    expect(half).toBeLessThan(full!);
    // The search box stays above it.
    expect(full! + navHeight(s)).toBeLessThanOrEqual(s.height - 78);
    const { top, bottom } = coverOf(s, true, "half", false);
    expect(s.height - top - bottom).toBeGreaterThan(100);
  }
});

test("the map under a full list stays as it was under half of one", () => {
  const s = size(390, 844);
  expect(coverOf(s, true, "full", false)).toEqual(coverOf(s, true, "half", false));
  expect(coverOf(s, true, "peek", false).bottom).toBeLessThan(coverOf(s, true, "half", false).bottom);
});

test("on a wide screen the panel covers the left and an open card the right", () => {
  const s = size(1440, 900);
  expect(coverOf(s, false, "half", false)).toEqual({ top: 0, bottom: 0, left: 416, right: 0 });
  expect(coverOf(s, false, "half", true).right).toBe(388);
  // Even on a tablet there is map between the two.
  const tablet = coverOf(size(768, 1024), false, "half", true);
  expect(768 - tablet.left - tablet.right).toBeGreaterThan(60);
});

test("what a camera hides counts as covered, with a card and without", () => {
  const s = size(844, 390, { ...NONE, left: 59, right: 59 });
  expect(coverOf(s, false, "half", false)).toMatchObject({ left: 59 + 16 + 340, right: 59 });
  expect(coverOf(s, false, "half", true).right).toBe(59 + 16 + 320);
  expect(coverOf(size(390, 844, { ...NONE, top: 47, bottom: 34 }), true, "half", false).top).toBe(125);
});

test("the start screen's globe leaves the words alone", () => {
  for (const [width, height] of [[390, 844], [375, 667], [360, 640]] as const) {
    const { cover, radius } = startGlobe(size(width, height), true);
    const middle = (cover.top + height) / 2;
    expect(middle - radius).toBeGreaterThan(370);
    // And some of it still shows over the notes and the tabs.
    expect(middle - radius).toBeLessThan(height - 150);
  }
  const { cover, radius } = startGlobe(size(1440, 900), false);
  expect((cover.left + 1440) / 2 - radius).toBeGreaterThan(56 + 520);
});

test("on a phone the globe starts under the words, however far down they go", () => {
  for (const words of [480, 600]) {
    const { cover, radius } = startGlobe(size(390, 844), true, words);
    expect((cover.top + 844) / 2 - radius).toBeGreaterThan(words - 1);
  }
});

test("a phone is a narrow window that isn't on its side", () => {
  expect([[390, 844], [479, 300], [700, 900]].every(([width, height]) => isPhone({ width: width!, height: height! }))).toBe(true);
  expect([[844, 390], [700, 500], [760, 900], [1440, 900]].some(([width, height]) => isPhone({ width: width!, height: height! }))).toBe(false);
});

const desktop = { width: 1440, height: 900 };

test("a menu hangs under its button", () => {
  expect(hang({ left: 40, bottom: 240 }, { width: 340, height: 500 }, desktop)).toEqual({ left: 40, top: 248, most: 560 });
});

test("near the bottom or the right it moves in, and never leaves the window", () => {
  for (const window of [desktop, { width: 844, height: 390 }]) {
    for (const button of [{ left: 40, bottom: window.height - 20 }, { left: window.width - 60, bottom: 100 }]) {
      const { left, top, most } = hang(button, { width: 340, height: 700 }, window);
      expect(left + 340).toBeLessThanOrEqual(window.width - 8);
      expect(top).toBeGreaterThanOrEqual(8);
      expect(top + most).toBeLessThanOrEqual(window.height);
      expect(most).toBeGreaterThan(300);
    }
  }
});

test("on a low phone half a sheet leaves the player and the map's note their places", () => {
  const OVER = 82;
  for (const [width, height] of [[320, 480], [375, 480]] as const) {
    const { top, bottom } = coverOf(size(width, height), true, "half", false, OVER);
    expect(height - top - bottom).toBeGreaterThanOrEqual(OVER + 60);
  }
  expect(sheetHeight("half", size(320, 360), false, OVER)).toBe(sheetHeight("peek", size(320, 360)));
  expect(sheetHeight("half", size(390, 844), false, OVER)).toBe(sheetHeight("half", size(390, 844)));
});

test("the map's note counts as cover, but not on a low phone, which would have no map left", () => {
  expect([844, 701, 700, 667, 568].map((height) => noteHeight(size(390, height), true) > 60)).toEqual([true, true, false, false, false]);
  expect(noteHeight(size(390, 844), false)).toBe(0);
});

test("a tablet held upright has half its height for the map over a card", () => {
  const s = size(820, 1180);
  const { top, bottom } = coverOf(s, true, "half", true);
  expect(s.height - top - bottom).toBeGreaterThan(400);
  expect(sheetHeight("half", s, true)).toBe(590);
});

test("in the new look a tablet held upright has a phone's layout", () => {
  expect([[820, 1180], [768, 1024]].map(([width, height]) => [isPhone({ width: width!, height: height! }, true), isPhone({ width: width!, height: height! }, false)])).toEqual([[true, false], [true, false]]);
  expect([[1180, 820], [1024, 1366], [844, 390]].some(([width, height]) => isPhone({ width: width!, height: height! }, true))).toBe(false);
});
