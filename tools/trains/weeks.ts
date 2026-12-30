// Which week of a timetable to show. Pure.
const DAY = 86_400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const mondayOf = (day: string) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

/** Easter Sunday, by the usual Gregorian sums. */
export function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

/** Weeks when most of these railways run a holiday timetable: Christmas to Epiphany, and those with Good Friday or Easter Monday. */
export function holiday(monday: string): boolean {
  const sunday = addDays(monday, 6);
  const year = Number(monday.slice(0, 4));
  const spans = [year - 1, year, year + 1].flatMap((y) => [[`${y}-12-24`, `${y + 1}-01-06`], [addDays(easter(y), -2), addDays(easter(y), 1)]] as [string, string][]);
  return spans.some(([from, to]) => from <= sunday && to >= monday);
}

/**
 * The Mondays to try, best first: the furthest ordinary week that starts within two weeks, then
 * nearer ones, then up to three weeks out for when all of those are holidays.
 */
export function candidates(today: string): string[] {
  const first = mondayOf(today);
  return [14, 7, 0, 21].map((n) => addDays(first, n)).filter((monday) => !holiday(monday));
}
