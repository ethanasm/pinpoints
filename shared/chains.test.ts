import { expect, test } from "vitest";
import { CHAINS } from "./chains.ts";

test("the seven chains have unique ids and names", () => {
  expect(CHAINS).toHaveLength(7);
  expect(new Set(CHAINS.map((c) => c.id)).size).toBe(7);
  expect(new Set(CHAINS.map((c) => c.name)).size).toBe(7);
});
