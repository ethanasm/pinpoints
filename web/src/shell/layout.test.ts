import { expect, test } from "vitest";
import { hang } from "./layout.ts";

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
