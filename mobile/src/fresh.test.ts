import { expect, test } from "vitest";
import { shouldFetch, shouldUse } from "./fresh.ts";

const copy = (version: string, built: string) => ({ version, built });

test("the newer copy is used, and a download is never fetched twice", () => {
  const inside = copy("a", "2027-01-04");
  const same = copy("b", "2027-01-04");
  expect(shouldUse(copy("b", "2027-01-11"), inside)).toBe(true);
  expect(shouldUse(copy("b", "2026-12-28"), inside)).toBe(false);
  // Built on one day but packed another way: fetched once, then kept.
  expect(shouldFetch(same, inside)).toBe(true);
  expect(shouldUse(same, inside)).toBe(true);
  expect(shouldFetch(same, same)).toBe(false);
});

test("older hotels on the site are left alone", () => {
  expect(shouldFetch(copy("b", "2026-12-28"), copy("a", "2027-01-04"))).toBe(false);
});
