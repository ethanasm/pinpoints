// The train data in data/. One file per source, so that each keeps its own terms.
// tools/trains/build.ts writes them and the site's build reads them.

/** Where people can use a stop. 0 is on and off, 1 only on, 2 only off. Stops with neither are left out. */
export type Use = 0 | 1 | 2;

/** Name, latitude, longitude, and how many minutes its clock is ahead of the one its file is on. */
export type StationRow = [name: string, lat: number, lon: number, shift: number];

/** Minutes after midnight when it leaves its first stop, the days it runs (Monday is 1, Sunday 64), and its number. */
export type Run = [leaves: number, days: number, number: string];

/**
 * Trains of one railway and kind with the same stops and the same times between them. `times` has two
 * numbers a stop, arriving and leaving, in minutes after the train leaves its first one. `use` has a
 * digit a stop, and is left out when every stop is 0.
 */
export type TrainRow = [railway: string, kind: string, stops: number[], times: number[], runs: Run[], use?: string];

export interface TrainsFile {
  source: string;
  license: string;
  country: string;
  /** The Monday of the week these trains run in. */
  week: string;
  /** The day this was last read from the source. */
  read: string;
  /** The day the source made its timetable, for one that nobody updates. Shown on every result, and never too old. */
  asOf?: string;
  /** The time zone `leaves` is read in, such as Europe/Paris. */
  zone: string;
  stations: StationRow[];
  trains: TrainRow[];
}

/** Which town a station is in. The town is empty when nobody knows. */
export type SpotRow = [lat: number, lon: number, town: string, where: string, country: string, alias: string[]];

export interface StationsFile {
  license: string;
  source: string;
  stations: SpotRow[];
}

export const spotKey = (lat: number, lon: number) => `${lat.toFixed(3)},${lon.toFixed(3)}`;

/** How many days a week a train runs. */
export const daysIn = (days: number) => { let n = 0; for (let d = days; d; d >>= 1) n += d & 1; return n; };
/** The same days, `by` days later. */
export const later = (days: number, by: number) => { const n = ((by % 7) + 7) % 7; return ((days << n) | (days >> (7 - n))) & 127; };

const DAY = 86_400_000;
/** Days since a source was last read. One that nobody updates says its date on every result instead, and is never too old. */
const since = ({ read, asOf }: Pick<TrainsFile, "read" | "asOf">, today: string) => (asOf ? 0 : (Date.parse(today) - Date.parse(read)) / DAY);
/** Too old to go by, so its trains aren't shown. */
export const tooOld = (file: Pick<TrainsFile, "read" | "asOf">, today: string) => since(file, today) > 42;
/** Old enough to say so. */
export const aging = (file: Pick<TrainsFile, "read" | "asOf">, today: string) => since(file, today) > 14;

/** British companies whose every train is in the data. The others' slow and short ones are left out (tools/trains/british.ts). */
export const BRITISH_WHOLE = new Set(["Avanti West Coast", "LNER", "CrossCountry", "TransPennine Express", "Hull Trains", "Grand Central", "Lumo", "Caledonian Sleeper"]);
