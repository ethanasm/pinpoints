import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import config from "./playwright.config.ts";

test("CI runs the browser tests of every project", () => {
  const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  const rows = [...workflow.matchAll(/\{\s*project:\s*([\w-]+)([^}\n]*)\}/g)];
  const byProject = new Map<string, Array<{ shard?: number; shards?: number }>>();
  for (const [, project, rest] of rows) {
    const match = rest!.match(/\bshard:\s*(\d+),\s*shards:\s*(\d+)/);
    const list = byProject.get(project!) ?? [];
    list.push(match ? { shard: Number(match[1]), shards: Number(match[2]) } : {});
    byProject.set(project!, list);
  }
  expect([...byProject.keys()]).toEqual(config.projects!.map((project) => project.name));
  for (const [project, entries] of byProject) {
    const total = entries[0]?.shards;
    if (total === undefined) {
      expect(entries, project).toEqual([{}]);
    } else {
      expect(entries.every((e) => e.shards === total), project).toBe(true);
      expect(entries.map((e) => e.shard), project).toEqual(Array.from({ length: total }, (_, i) => i + 1));
    }
  }
});
