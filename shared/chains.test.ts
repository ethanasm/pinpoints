import { expect, test } from "vitest";
import { CHAINS } from "./chains.ts";

test("the ten chains have unique ids and names", () => {
  expect(CHAINS).toHaveLength(10);
  expect(new Set(CHAINS.map((c) => c.id)).size).toBe(10);
  expect(new Set(CHAINS.map((c) => c.name)).size).toBe(10);
});
