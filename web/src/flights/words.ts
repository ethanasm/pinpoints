// The words on the Flights side that depend on a count or a date.
import type { Airport, Leg, Net, Spot } from "./net.ts";

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Tracking misses a few flights, so big counts are rounded. */
export const rounded = (n: number) => (n < 20 ? n : n < 100 ? 5 * Math.round(n / 5) : n < 1000 ? 10 * Math.round(n / 10) : 50 * Math.round(n / 50));
export const aWeek = (n: number) => (n ? `about ${rounded(n).toLocaleString("en-US")} a week` : "");
/** The same where a line under the list says that counts are approximate. */
export const weekly = (n: number) => aWeek(n).replace("about ", "");
/** For an airline that flies there, where the count would be far too low. */
export const UNCOUNTED = "Too few tracked to say how often";

const short = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const date = (iso: string) => short.format(new Date(`${iso}T00:00:00Z`));
export const daysBefore = (iso: string, days: number) => date(new Date(Date.parse(iso) - days * 86_400_000).toISOString().slice(0, 10));

/** "Dec 21 to 27, 2026", or "Dec 28, 2026 to Jan 3, 2027". */
export function span(from: string, to: string): string {
  const [year, end] = [from.slice(0, 4), to.slice(0, 4)];
  if (year !== end) return `${date(from)}, ${year} to ${date(to)}, ${end}`;
  return `${date(from)} to ${from.slice(5, 7) === to.slice(5, 7) ? Number(to.slice(8)) : date(to)}, ${end}`;
}

/** Whether the week had Christmas or New Year in it, when airlines fly differently. */
export const holiday = ({ from, to }: Pick<Net, "from" | "to">) => [`${from.slice(0, 4)}-12-25`, `${to.slice(0, 4)}-01-01`].some((day) => day >= from && day <= to);

const DAY = 86_400_000;
/** "" is current, "old" missed a refresh, "gone" is too old to go by. */
export function age(to: string, now = Date.now()): "" | "old" | "gone" {
  const days = (now - Date.parse(to)) / DAY;
  return days > 42 ? "gone" : days > 14 ? "old" : "";
}

/** "United, Alaska and 4 more". */
export function names(legs: Leg[]): string {
  const all = [...new Set(legs.map((leg) => leg.airline.name))];
  if (all.length < 3) return all.join(" and ");
  return all.length === 3 ? `${all[0]}, ${all[1]} and ${all[2]}` : `${all[0]}, ${all[1]} and ${all.length - 2} more`;
}

/** "SFO to HND, NRT". */
export const codes = (from: Spot, to: Spot) => [from, to].map((s) => (s.airports.length > 3 ? `all ${s.label}` : s.airports.map((a) => a.code).join(", "))).join(" to ");

/** What to say where tracking misses flights, or "". */
export function gap(airports: Airport[]): { title: string; text: string } | null {
  const worst = airports.filter((a) => a.share >= 0).sort((a, b) => a.share - b.share)[0];
  if (!worst || worst.share >= 80) return null;
  return worst.share < 50
    ? { title: `Most flights at ${worst.label} are missing`, text: "Few people track planes near it. Airlines, routes and flights a week are all likely to be higher than this." }
    : { title: `Some flights at ${worst.label} are missing`, text: "Tracking is patchy near it, so some counts are low." };
}
