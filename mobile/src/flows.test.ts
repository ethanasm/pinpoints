import { readdirSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { expect, test } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const flows = ["", "look/", "paid/"].flatMap((folder) => readdirSync(`${root}/mobile/e2e/${folder}`).filter((file) => file.endsWith(".yaml")).map((file) => folder + file.replace(".yaml", ""))).sort();

test("every simulator flow runs in one part of ios.yml", () => {
  const parts = [...readFileSync(`${root}/.github/workflows/ios.yml`, "utf8").matchAll(/^ +flows: (.+)$/gm)].flatMap(([, names]) => names!.split(" "));
  // look/look runs twice, once in the dark and once with large text.
  expect(parts.sort()).toEqual([...flows, "look/look"].sort());
});

test("a flow has the name of its file, which is how ios-flows.sh knows what passed", () => {
  for (const flow of flows) expect(readFileSync(`${root}/mobile/e2e/${flow}.yaml`, "utf8")).toMatch(new RegExp(`^name: ${basename(flow)}$`, "m"));
});
