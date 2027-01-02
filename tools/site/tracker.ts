// Writes web/src/track/unknown.ts, the airports of ours that Vacation Price Tracker doesn't know. Run it by hand before its
// link is switched on, and after they or we add airports: node tools/site/tracker.ts ../vacation-price-tracker
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.argv[2];
if (!root) throw new Error("Say where Vacation Price Tracker is checked out.");
const theirs = async (path: string): Promise<Set<string>> => {
  const { airports } = await import(pathToFileURL(resolve(root, path)).href) as { airports: { code: string }[] };
  return new Set(airports.map(({ code }) => code));
};
const [web, app] = await Promise.all(["apps/web/src/data/airports.ts", "apps/mobile/lib/airports-data.ts"].map(theirs));
const { airports } = JSON.parse(readFileSync("data/airports.json", "utf8")) as { airports: [string, ...unknown[]][] };
// Also the ones without a flight so far, so that a route which a later week adds is covered.
const unknown = airports.map(([code]) => code).filter((code) => !web!.has(code) || !app!.has(code)).sort();
// A list that isn't the one meant would take the button off most flights.
if (unknown.length > airports.length / 4) throw new Error(`${unknown.length} of ${airports.length} are unknown there, which can't be right.`);
const lines = Array.from({ length: Math.ceil(unknown.length / 20) }, (_, i) => `  ${unknown.slice(i * 20, i * 20 + 20).join(" ")}`);
writeFileSync("web/src/track/unknown.ts", `// Made by tools/site/tracker.ts. Our airports that Vacation Price Tracker's website or app doesn't have.
// Marked as pure, so that a site built without the link leaves it out.
export const UNKNOWN: ReadonlySet<string> = /* @__PURE__ */ (() => new Set(\`
${lines.join("\n")}
\`.trim().split(/\\s+/)))();
`);
console.log(`${unknown.length} of our ${airports.length} airports aren't known there.`);
