import { readdirSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { expect, test } from "vitest";
import { EVERY, NEW_LOOK } from "../../tools/ship/parts.ts";

const root = resolve(import.meta.dirname, "../..");
const flows = ["", "look/", "paid/"].flatMap((folder) => readdirSync(`${root}/mobile/e2e/${folder}`).filter((file) => file.endsWith(".yaml")).map((file) => folder + file.replace(".yaml", ""))).sort();

test("every simulator flow runs in one part of the full run", () => {
  // look/look runs twice, once in the dark and once with large text. look/journey is only in the new look.
  expect(EVERY.flatMap(({ flows: names }) => names.split(" ")).sort()).toEqual([...flows.filter((flow) => flow !== "look/journey"), "look/look"].sort());
  for (const { flows: names } of NEW_LOOK) expect(names).toBe("look/look look/journey");
});

test("a flow has the name of its file, which is how ios-flows.sh knows what passed", () => {
  for (const flow of flows) expect(readFileSync(`${root}/mobile/e2e/${flow}.yaml`, "utf8")).toMatch(new RegExp(`^name: ${basename(flow)}$`, "m"));
});
