// The typical weather as the site serves it: a small index at a fixed address, and the file at one that changes with it.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ClimateFile, ClimateIndex } from "../../shared/climate.ts";

/** By path. Empty when there is none, or when it can't be read: everything else works without it. */
export function climateFiles(folder = join(import.meta.dirname, "../../data")): Map<string, string> {
  const path = join(folder, "climate.json");
  if (!existsSync(path)) return new Map();
  try {
    const file = JSON.parse(readFileSync(path, "utf8")) as ClimateFile;
    const body = JSON.stringify(file);
    const version = `climate-${createHash("sha256").update(body).digest("hex").slice(0, 10)}`;
    const to = `data/${version}/climate.json`;
    const index: ClimateIndex = { version, built: file.built, path: `/${to}`, airports: file.airports.length };
    return new Map([["data/climate.json", JSON.stringify(index)], [to, body]]);
  } catch (error) {
    console.warn(`::warning::Built without typical weather: ${error instanceof Error ? error.message : error}`);
    return new Map();
  }
}
