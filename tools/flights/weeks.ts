// Weeks run Monday to Sunday by the clock at the airport a flight leaves, so that a daily flight
// counts seven times. Pure.
import { addDays } from "./archive.ts";

const DAY = 86_400;
/** Weeks kept, and so how far back a route is judged. */
export const KEPT = 4;
/** When a day turns over: the quiet hour before the first departures, by the sun. */
const TURN = 4.5 * 3600;

/** The Mondays of the last whole weeks, oldest first. One is whole once the archive has the Monday after it. */
export function lastWeeks(today: string, count = KEPT): string[] {
  // The archive for a day is out by the following morning.
  const latest = addDays(today, -1);
  const weekday = (new Date(latest).getUTCDay() + 6) % 7;
  const monday = addDays(latest, -weekday - 7);
  return Array.from({ length: count }, (_, i) => addDays(monday, -7 * (count - 1 - i)));
}

/** The archive days a week needs. It runs over at both ends, because the world's Mondays do. */
export const daysOf = (monday: string): string[] => Array.from({ length: 9 }, (_, i) => addDays(monday, i - 1));

/**
 * How many of a week's own days the archive has, and whether a day on either side of it is missing.
 * Those two hold Sunday evening in the Americas and Monday morning in Asia: too little to scale
 * the week's counts by, but reason to read it again.
 */
export function daysHeld(monday: string, has: (day: string) => boolean): { days: number; short: boolean } {
  const held = daysOf(monday).map(has);
  return { days: held.slice(1, 8).filter(Boolean).length, short: !held[0] || !held[8] };
}

/** A route's numbers moved from one list of weeks to another: each week it still has keeps its own, and the others get `none`. */
export const moveTo = <T>(from: string[], to: string[], list: T[] | undefined, none: T): T[] => to.map((monday) => list?.[from.indexOf(monday)] ?? none);

/** Whether a week read now should take the place of the one there is: never one with more of it missing. */
export function better(now: { days: number; short?: boolean }, before: { days: number; short?: boolean } | undefined, again: boolean): boolean {
  if (!before || now.days > before.days) return true;
  if (now.days < before.days || (now.short && !before.short)) return false;
  return again || (!now.short && !!before.short);
}

/** The day of the week a flight belongs to, 0 to 6 from Monday, or nothing if it is in another week. */
export function dayIn(monday: string, at: number, lon: number): number | undefined {
  const local = at + (lon / 15) * 3600 - TURN;
  const day = Math.floor((local - Date.parse(monday) / 1000) / DAY);
  return day >= 0 && day < 7 ? day : undefined;
}
