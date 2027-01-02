// The typical weather as the site serves it: a small index at a fixed address, and the file at one that changes with it.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ClimateFile, ClimateIndex } from "../../shared/climate.ts";

/** Null when there is none, or when it can't be read: everything else works without it. */
export function climateFile(folder = join(import.meta.dirname, "../../data")): { version: string; file: ClimateFile; body: string } | null {
  const path = join(folder, "climate.json");
  if (!existsSync(path)) return null;
  try {
    const file = JSON.parse(readFileSync(path, "utf8")) as ClimateFile;
    const body = JSON.stringify(file);
    return { version: `climate-${createHash("sha256").update(body).digest("hex").slice(0, 10)}`, file, body };
  } catch (error) {
    console.warn(`::warning::Built without typical weather: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

/** By path. Empty when there is none. */
export function climateFiles(folder?: string): Map<string, string> {
  const made = climateFile(folder);
  if (!made) return new Map();
  const { version, file, body } = made;
  const to = `data/${version}/climate.json`;
  const index: ClimateIndex = { version, built: file.built, path: `/${to}`, airports: file.airports.length };
  return new Map([["data/climate.json", JSON.stringify(index)], [to, body]]);
}
