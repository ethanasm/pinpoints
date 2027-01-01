// Builds data/flights.json and data/airports.json from days read by `day.ts`. Run weekly by
// .github/workflows/flights.yml, or by hand with `npm run flights`.
//
//   build.ts --plan          prints the archive days still needed, as JSON
//   build.ts [folder]        reads those days from the folder, and writes nothing if a check fails
//   --today 2026-12-29       pretends it is another day
//   --again                  reads all four weeks again, for when more is kept of each flight than before
//   --accept                 publishes even if a check fails
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { minutesOf, routesShown, type AirportsFile, type FlightsFile, type RouteRow, type Timed, type Week } from "../../shared/flights.ts";
import { findEnds, km } from "./ends.ts";
import { changes, FEWEST_DAYS, median, problems, wholeDay } from "./gates.ts";
import { fromLine } from "./legs.ts";
import { getAirports, getCallsigns, getSales } from "./sources.ts";
import { tally, type Airlines, type Tally } from "./tally.ts";
import { daysHeld, daysOf, KEPT, lastWeeks } from "./weeks.ts";

const DATA = join(import.meta.dirname, "../../data");
/** More flights a week than this under a callsign code nobody has classed, and the build stops. */
const UNKNOWN = 60;

const args = process.argv.slice(2);
const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const today = option("--today") ?? new Date().toISOString().slice(0, 10);
const out = option("--out") ?? DATA;
const read = <T>(name: string): T => JSON.parse(readFileSync(join(DATA, name), "utf8")) as T;

const old = existsSync(join(DATA, "flights.json")) && !args.includes("--fresh") ? read<FlightsFile>("flights.json") : undefined;
const weeks = lastWeeks(today);
/** Weeks not read yet, and those read with days missing, in case the archive has them now. A week short of one day, or of one beside it, gets one more try. */
const again = args.includes("--again");
const missing = weeks.filter((monday, i) => again || !old?.weeks.some((w) => w.from === monday && (i >= KEPT - 2 ? w.days === 7 && !w.short : w.days >= FEWEST_DAYS)));

if (args.includes("--plan")) {
  console.log(JSON.stringify([...new Set(missing.flatMap(daysOf))].sort()));
  process.exit(0);
}
if (!missing.length) {
  console.log(`Already up to date with the week from ${weeks.at(-1)}.`);
  process.exit(0);
}

const folder = args.find((a, i) => !a.startsWith("--") && !["--today", "--out"].includes(args[i - 1]!)) ?? join(DATA, "../.cache/flights/legs");
const saved = new Set(existsSync(folder) ? readdirSync(folder).map((name) => name.slice(0, 10)) : []);
const legsOn = (day: string) => gunzipSync(readFileSync(join(folder, `${day}.csv.gz`))).toString().split("\n").filter(Boolean).map(fromLine);
/** Days caught from start to end. One with a hole in it counts as missing. */
const have = new Set([...new Set(missing.flatMap(daysOf))].filter((day) => {
  if (!saved.has(day)) return false;
  const good = wholeDay(day, legsOn(day));
  if (!good) console.log(`::warning::Hours of ${day} are missing from the archive, so it doesn't count`);
  return good;
}));
const lists = read<Airlines>("airlines.json");
const airports = await getAirports(existsSync(join(DATA, "airports.json")) ? read<AirportsFile>("airports.json").airports : []);
const places = airports.map(([code, , , , lat, lon, busy, , feet]) => ({ code, lat, lon, busy, feet }));
const lon = new Map(places.map((a) => [a.code, a.lon]));
const list = await getCallsigns(new Map(airports.map((a) => [a[7], a[0]])));
const sales = await getSales(today);

// --- Each new week ---
const fresh = new Map<string, Tally>();
const info = new Map<string, Week>((old?.weeks ?? []).map((w) => [w.from, w]));
for (const monday of missing) {
  const days = daysOf(monday).filter((day) => have.has(day));
  const { days: whole, short } = daysHeld(monday, (day) => have.has(day));
  const before = info.get(monday);
  if (before && (whole < before.days || (!again && whole === before.days && (short || !before.short)))) continue;
  const flights = findEnds(days.flatMap(legsOn), places, list);
  const week = tally(monday, flights, (code) => lon.get(code)!, lists, sales, list);
  const total = [...week.routes.values()].flat().reduce((a, b) => a + b, 0);
  fresh.set(monday, week);
  info.set(monday, { from: monday, days: whole, flights: total, ...(short && { short }) });
  console.log(`Week from ${monday}: ${whole} of 7 days${short ? ", a day beside it missing" : ""}, ${total} passenger flights, ${week.freight} freight, ${week.unsold} regional flights nobody is known to sell, ${week.routes.size} airline routes`);
}

// --- Four weeks together ---
const proven = new Set([...(old?.routes ?? []).map(([from, to, airline]) => `${from}-${to} ${airline}`), ...[...fresh.values()].flatMap((w) => [...w.proven])]);
const kept = new Map<string, { counts: number[]; quiet: number; times: Timed[] }>();
const at = (key: string) => {
  const row = kept.get(key) ?? { counts: Array.from({ length: KEPT }, () => 0), quiet: 7 * KEPT, times: Array.from({ length: KEPT }, (): Timed => 0) };
  kept.set(key, row);
  return row;
};
const wrong = new Set(lists.wrong);
for (const [from, to, airline, counts, quiet, times] of [...(old?.routes ?? []), ...(old?.maybe ?? [])]) {
  const key = `${from}-${to} ${airline}`;
  // Dropped since: an airline or a route that turned out not to belong.
  if (!lists.airlines[airline] || wrong.has(key)) continue;
  const row = at(key);
  old!.weeks.forEach((w, i) => {
    if (!weeks.includes(w.from) || fresh.has(w.from)) return;
    row.counts[weeks.indexOf(w.from)] = counts[i]!;
    row.times[weeks.indexOf(w.from)] = times?.[i] ?? 0;
  });
  row.quiet = quiet + (Date.parse(weeks.at(-1)!) - Date.parse(old!.weeks.at(-1)!.from)) / 86_400_000;
}
for (const [monday, week] of fresh) {
  const i = weeks.indexOf(monday);
  for (const [key, days] of week.routes) {
    const row = at(key);
    row.counts[i] = days.reduce((a, b) => a + b, 0);
    const timed = week.minutes.get(key);
    if (timed) row.times[i] = [Math.round(median(timed)), timed.length];
    const lastDay = days.findLastIndex((n) => n > 0);
    row.quiet = Math.min(row.quiet, 7 * (KEPT - 1 - i) + 6 - lastDay);
  }
}
const history = weeks.map((from) => info.get(from) ?? { from, days: 0, flights: 0 });
const rows = [...kept].flatMap(([key, { counts, quiet, times }]): RouteRow[] => {
  const [route, airline] = key.split(" ") as [string, string];
  const [from, to] = route.split("-") as [string, string];
  return counts.some(Boolean) && lon.has(from) && lon.has(to) ? [times.some(Boolean) ? [from, to, airline, counts, quiet, times] : [from, to, airline, counts, quiet]] : [];
}).sort((a, b) => (a.slice(0, 3).join() < b.slice(0, 3).join() ? -1 : 1));
const real = ([from, to, airline]: RouteRow) => proven.has(`${from}-${to} ${airline}`);
const [routes, maybe] = [rows.filter(real), rows.filter((r) => !real(r))];

// --- What a person should look at ---
const shown = routesShown({ weeks: history, routes, maybe });
const by = new Map(shown.map((r) => [`${r.from}-${r.to} ${r.airline}`, r.n]));
const spot = new Map(places.map((a) => [a.code, a]));
const far = (r: { from: string; to: string }) => { const [a, b] = [spot.get(r.from)!, spot.get(r.to)!]; return km(a.lat, a.lon, b.lat, b.lon); };
console.log(`\n${shown.length} airline routes to show, ${new Set(shown.map((r) => r.from)).size} airports, ${new Set(shown.map((r) => r.airline)).size} airlines`);
const timed = new Set(rows.filter((r) => minutesOf(r)).map(([from, to, airline]) => `${from}-${to} ${airline}`));
console.log(`${Math.round((100 * shown.filter((r) => timed.has(`${r.from}-${r.to} ${r.airline}`)).length) / shown.length)}% of them with a flight time`);
const odd = shown.filter((r) => far(r) > 14_500 || (far(r) > 3000 && r.n > 2 && !by.has(`${r.to}-${r.from} ${r.airline}`)));
if (odd.length) console.log(`Worth checking (very long, or long and one way): ${odd.map((r) => `${r.from}-${r.to} ${r.airline} ${r.n}`).join(", ")}`);
const moved = changes(history, routes);
if (moved.length) console.log(`::warning::Airlines that changed a lot since the week before: ${moved.join(", ")}`);
const unknown = fresh.get(weeks.at(-1)!)?.unknown ?? new Map<string, number>();
console.log(`In no list: ${[...unknown].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([code, n]) => `${code} ${n}`).join(", ")}`);

const failed = problems(history, unknown, UNKNOWN);
if (failed.length) {
  console.log(`::error::${failed.join(". ")}. ${args.includes("--accept") ? "Published anyway." : "Nothing was written, so the last good data stays."}`);
  if (!args.includes("--accept")) process.exit(1);
}

const lines = (head: object, lists: Record<string, object[]>) => `${JSON.stringify(head).slice(0, -1)}${Object.entries(lists).map(([key, items]) => `,"${key}":[\n${items.map((item) => JSON.stringify(item)).join(",\n")}\n]`).join("")}}\n`;
const flightsFile: Omit<FlightsFile, "routes" | "maybe"> = { license: "ODbL-1.0, https://opendatacommons.org/licenses/odbl/1-0/", source: "Contains information from adsb.lol, which is made available under the ODbL. See NOTICE.md.", weeks: history };
const airportsFile: Omit<AirportsFile, "airports"> = { license: "CC BY 4.0, https://creativecommons.org/licenses/by/4.0/", source: "WhatFliesWhere, https://whatflieswhere.com/data. Shortened. See NOTICE.md." };
writeFileSync(join(out, "flights.json"), lines(flightsFile, { routes, maybe }));
writeFileSync(join(out, "airports.json"), lines(airportsFile, { airports }));
