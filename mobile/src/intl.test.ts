import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { AirportsFile } from "../../shared/flights.ts";
import type { StationsFile } from "../../shared/trains.ts";
import { DisplayNames, ListFormat } from "./intl.ts";

const read = <T>(name: string) => JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), "utf8")) as T;

test("every country in the data has the name that the site gives it", () => {
  const codes = new Set([...read<AirportsFile>("airports.json").airports.map((a) => a[3]), ...read<StationsFile>("stations.json").stations.map((s) => s[4])].filter(Boolean));
  const [own, real] = [new DisplayNames(), new Intl.DisplayNames("en", { type: "region", style: "short", fallback: "code" })];
  expect(codes.size).toBeGreaterThan(150);
  for (const code of codes) expect(own.of(code)).toBe(real.of(code));
});

test("lists read as they do on the site", () => {
  for (const type of ["conjunction", "disjunction"] as const) {
    const [own, real] = [new ListFormat("en-US", { type }), new Intl.ListFormat("en-US", { type })];
    for (const list of [[], ["A"], ["A", "B"], ["A", "B", "C"], ["A", "B", "C", "D"]]) expect(own.format(list)).toBe(real.format(list));
  }
  expect(new ListFormat().format(["A", "B"])).toBe("A and B");
});
