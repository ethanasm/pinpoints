// Averages by month from Meteostat's files. Pure.
import type { Months } from "../../shared/climate.ts";

export const YEARS: [number, number] = [1991, 2020];
/** Days that a month needs for its year to count. */
const DAYS = 25;
/**
 * Years of such months that an average needs. Set by comparing with the normals that weather services publish themselves:
 * in the worst month of a station, highs from 10 to 15 years were 0.5 °C off at half the stations and 1.2 at one in ten, and
 * rainy days from 15 to 20 years were 1.3 and 2.6 days off. Rain from fewer years was often 4 days off and more.
 */
const ENOUGH = { heat: 10, rain: 15 };

/** In °C, millimetres and days. */
export interface Station {
  high: Months | null;
  rain: Months | null;
  rainy: Months | null;
  /** The rain is what a weather service published, and not added up from days. */
  proven: boolean;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
/** All twelve, or nothing. */
const whole = (months: (number | null)[]): Months | null => (months.length === 12 && months.every((n) => n !== null && Number.isFinite(n)) ? (months as Months) : null);
const number = (text: string | undefined) => (text?.trim() ? Number(text) : null);

type Normals = Pick<Station, "high" | "rain">;

/** The normals a station already has: first year, last year, month, low, high, rain, and more. */
export function fromNormals(csv: string): Normals {
  const rows = new Map(csv.split("\n").map((line) => line.split(",")).filter(([from, to]) => Number(from) === YEARS[0] && Number(to) === YEARS[1]).map((row) => [Number(row[2]), row]));
  return { high: whole(MONTHS.map((m) => number(rows.get(m)?.[4]))), rain: whole(MONTHS.map((m) => number(rows.get(m)?.[5]))) };
}

/** The same worked out from its days: date, mean, low, high, rain, and more. An empty figure is a day nobody measured, and not a dry one. */
export function fromDays(csv: string): Omit<Station, "proven"> {
  type Sum = { days: number; sum: number; rainy: number };
  const highs = new Map<string, Sum>();
  const rains = new Map<string, Sum>();
  const add = (to: Map<string, Sum>, month: string, value: number | null) => {
    if (value === null || !Number.isFinite(value)) return;
    const sum = to.get(month) ?? { days: 0, sum: 0, rainy: 0 };
    sum.days++;
    sum.sum += value;
    if (value >= 1) sum.rainy++;
    to.set(month, sum);
  };
  for (const line of csv.split("\n")) {
    const year = Number(line.slice(0, 4));
    if (!(year >= YEARS[0] && year <= YEARS[1])) continue;
    const row = line.split(",");
    add(highs, line.slice(0, 7), number(row[3]));
    add(rains, line.slice(0, 7), number(row[4]));
  }
  /** The average over the years of what a day brings. */
  const perDay = (from: Map<string, Sum>, enough: number, what: (sum: Sum) => number) => (month: number): number | null => {
    const good = [...from].filter(([key, sum]) => Number(key.slice(5)) === month && sum.days >= DAYS);
    return good.length >= enough ? good.reduce((all, [, sum]) => all + what(sum) / sum.days, 0) / good.length : null;
  };
  const inMonth = (each: (month: number) => number | null) => whole(MONTHS.map((m) => {
    const day = each(m);
    return day === null ? null : day * (m === 2 ? 28.25 : [4, 6, 9, 11].includes(m) ? 30 : 31);
  }));
  return { high: whole(MONTHS.map(perDay(highs, ENOUGH.heat, (s) => s.sum))), rain: inMonth(perDay(rains, ENOUGH.rain, (s) => s.sum)), rainy: inMonth(perDay(rains, ENOUGH.rain, (s) => s.rainy)) };
}

const year = (months: Months) => months.reduce((sum, n) => sum + n, 0);

/** Whether two amounts of rain can both be right for one place. None at all only agrees with none. */
export function agree(a: Months, b: Months): boolean {
  const [less, more] = [year(a), year(b)].sort((x, y) => x - y) as [number, number];
  return less === more || (less > 0 && more - less <= Math.max(50, 0.3 * more));
}

/** Its own normals first, and its days for what those lack. */
export function station(normals: Normals, days: Omit<Station, "proven">): Station {
  // Some days say 0 where nobody measured. Then they add up to far less than the normals, and the rainy days are wrong too.
  const right = !normals.rain || !days.rain || agree(days.rain, normals.rain);
  return { high: normals.high ?? days.high, rain: normals.rain ?? days.rain, rainy: right ? days.rainy : null, proven: !!normals.rain };
}
