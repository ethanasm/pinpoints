// The words on the Trains side that depend on a count, a time or a date.
import { late, type Company, type Feed, type Net, type Spot } from "./net.ts";

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Trains a week the way people say it: "6 a week", "2 a day", "about 38 a day". */
export function often(n: number): string {
  if (n % 7 === 0) return `${(n / 7).toLocaleString("en-US")} a day`;
  return n < 14 ? `${n} a week` : `about ${Math.round(n / 7).toLocaleString("en-US")} a day`;
}

/** "1h 56m". */
export const long = (m: number) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`);

/** The clock at a place `ahead` minutes ahead of UTC. */
export function clock(utc: number, ahead: number): string {
  const m = (((utc + ahead) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
/** How many days after `from` the clock at a place has reached: "" on the same day, else "next day" or "2 days later". */
export function dayLater(utc: number, ahead: number): string {
  const days = Math.floor((utc + ahead) / 1440);
  return days < 1 ? "" : days === 1 ? "next day" : `${days} days later`;
}

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** 0 for Monday. */
export const weekday = (now = new Date()) => (now.getDay() + 6) % 7;

const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const full = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
export const day = (iso: string) => date.format(new Date(`${iso}T00:00:00Z`));
export const fullDay = (iso: string) => full.format(new Date(`${iso}T00:00:00Z`));

/** "SNCF, Eurostar and 2 more". */
export function names(all: Pick<Company, "name">[]): string {
  const n = all.map((c) => c.name);
  if (n.length < 3) return n.join(" and ");
  return n.length === 3 ? `${n[0]}, ${n[1]} and ${n[2]}` : `${n[0]}, ${n[1]} and ${n.length - 2} more`;
}
export const list = (all: string[]) => new Intl.ListFormat("en-US").format(all);

/** "the United States" but "Austria", inside a sentence. */
export const the = (country: string) => (/^(United|Netherlands)/.test(country) ? `the ${country}` : country);

export interface Remark { title: string; text: string }

/** For a country whose timetable is hidden for its age. */
export const staleRemark = (country: string): Remark => ({ title: `Our timetable for ${the(country)} is out of date.`, text: "The weekly update hasn't come through, so its trains are hidden until it does." });

export const NO_BRIGHTLINE: Remark = { title: "Brightline trains aren't included.", text: "They run between Miami and Orlando." };
export const NO_ITALY: Remark = { title: "Some trains to and from Italy are missing.", text: "We don't have Italy's own timetable, so some trains end at its border here, or aren't here at all." };

/** For a country with only the trains that come in from others. */
export const partRemark = (country: string): Remark => ({ title: `Many trains in ${the(country)} are missing.`, text: "We don't have its own timetable yet, only trains that other countries' timetables list." });

/** What to say about places and files that aren't complete. */
export function remarks(net: Net, spots: Spot[], feeds: Feed[]): Remark[] {
  const out: Remark[] = [];
  const open = [...new Map(spots.map(({ town }) => [town.cc, town.country])).entries()];
  for (const [cc, country] of open) if (net.stale.has(cc)) out.push(staleRemark(country));
    else if (!net.covered.has(cc)) out.push(partRemark(country));
  for (const [cc, country] of open) {
    const more = net.gaps(cc);
    if (more.length && net.covered.has(cc)) out.push({ title: `Some trains in ${the(country)} are missing.`, text: more.join(" ") });
  }
  if (spots.some(net.noBrightline)) out.push(NO_BRIGHTLINE);
  const [from, to] = spots;
  if (from && (to ? net.noTransit(from, to) : net.noItaly(from))) out.push(NO_ITALY);
  if (from && (to ? net.slower(from, to) : from.town.cc === "GB")) out.push({ title: "Slower local trains aren't included.", text: to ? "There may be more direct trains between these two than the ones here." : "Only long-distance trains are here." });
  // On every page about that country, even one with no train to show.
  for (const f of net.feeds) if (f.asOf && (feeds.includes(f) || open.some(([cc]) => cc === f.country))) out.push({ title: `Timetable from ${fullDay(f.asOf)}.`, text: "Nobody has published a newer one, so check with the railway." });
  const old = late(net, feeds);
  if (old.length) out.push({ title: "Some of these times are getting old.", text: `The timetable was last read on ${day(old.map((f) => f.read).sort()[0]!)}, and the weekly update hasn't come through since.` });
  return out;
}

/** Who the timetables are from, for the line under a list. */
export const credit = (feeds: Feed[]) => list(feeds.map((f) => f.source.replace(/,\s*https?:\/\/[^\s,]+/g, "").replace(/https?:\/\/(?:www\.)?/g, ""))).replace(/\.$/, "");
