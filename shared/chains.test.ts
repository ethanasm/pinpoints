import { expect, test } from "vitest";
import { CHAINS } from "./chains.ts";

test("the eight chains have unique ids and names", () => {
  expect(CHAINS).toHaveLength(8);
  expect(new Set(CHAINS.map((c) => c.id)).size).toBe(8);
  expect(new Set(CHAINS.map((c) => c.name)).size).toBe(8);
});
