import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import config from "./playwright.config.ts";

test("CI runs the browser tests of every project", () => {
  const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  const inCI = [...workflow.matchAll(/\{ project: ([\w-]+),/g)].map((match) => match[1]);
  expect(inCI).toEqual(config.projects!.map((project) => project.name));
});
