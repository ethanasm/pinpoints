import { expect, test } from "vitest";
import { CHAINS } from "./chains.ts";

test("the nine chains have unique ids and names", () => {
  expect(CHAINS).toHaveLength(9);
  expect(new Set(CHAINS.map((c) => c.id)).size).toBe(9);
  expect(new Set(CHAINS.map((c) => c.name)).size).toBe(9);
});
