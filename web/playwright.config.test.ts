import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import config from "./playwright.config.ts";

test("CI runs the browser tests of every project", () => {
  const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  const rows = [...workflow.matchAll(/\{\s*project:\s*([\w-]+)([^}\n]*)\}/g)];
  const byProject = new Map<string, Array<{ shard?: number; shards?: number }>>();
  for (const [, project, rest] of rows) {
    // Once more on the old look.
    if (/\bold:\s*true\b/.test(rest!)) continue;
    const shard = rest!.match(/\bshard:\s*(\d+)\b/);
    const shards = rest!.match(/\bshards:\s*(\d+)\b/);
    expect(Boolean(shard), `${project}: ${rest}`).toBe(Boolean(shards));
    const list = byProject.get(project!) ?? [];
    list.push(shard && shards ? { shard: Number(shard[1]), shards: Number(shards[1]) } : {});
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
