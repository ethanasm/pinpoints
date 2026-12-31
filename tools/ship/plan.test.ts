import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { last, newer, next, plan } from "./plan.ts";

test("a feature raises the middle number, anything else the last", () => {
  expect(next("0.2.0", ["fix(mobile): a", "chore: b"])).toBe("0.2.1");
  expect(next("0.2.3", ["fix: a", "feat(mobile): b"])).toBe("0.3.0");
  expect(next("0.2.3", ["feat: b"])).toBe("0.3.0");
  expect(next("0.2.3", ["fix: make feat: work"])).toBe("0.2.4");
});

test("a breaking change never makes 1.0.0 by itself", () => {
  expect(next("0.9.4", ["feat(mobile)!: a"])).toBe("0.10.0");
  expect(next("0.9.4", ["fix!: a"])).toBe("0.10.0");
  expect(next("1.4.2", ["fix!: a"])).toBe("2.0.0");
});

test("the last release is the highest tag, not the last in the alphabet", () => {
  expect(last(["mobile-v0.9.0", "mobile-v0.10.0", "mobile-v0.2.11", "mobile-vnext", "v9.0.0"])).toBe("0.10.0");
  expect(last([])).toBeNull();
  expect(newer("0.10.0", "0.9.9")).toBe(true);
  expect(newer("0.9.9", "0.9.9")).toBe(false);
});

const base = { written: "0.2.0", released: "0.2.4", subjects: ["fix: a"], byHand: false };
test("a version is sent when the app changed", () => {
  expect(plan({ ...base, released: null, subjects: [] })).toEqual({ version: "0.2.0" });
  expect(plan(base)).toEqual({ version: "0.2.5" });
  expect(plan({ ...base, written: "1.0.0" })).toEqual({ version: "1.0.0" });
  expect(plan({ ...base, subjects: [] })).toBeNull();
  expect(plan({ ...base, subjects: [], byHand: true })).toEqual({ version: "0.2.5" });
});

test("the version written down is one that can be counted from", () => {
  const { version } = JSON.parse(readFileSync(join(import.meta.dirname, "../../mobile/package.json"), "utf8")) as { version: string };
  expect(() => next(version, [])).not.toThrow();
});
