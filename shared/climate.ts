// Typical weather by month, as averages of 1991 to 2020. tools/climate/ writes data/climate.json and
// tools/site/climate.ts the copy that the site serves. Only Explore (web/src/explore/) shows it.
//
// What a place has no figure for is unknown: it never counts as zero, and never passes a filter.

/** Twelve figures, January first. */
export type Months = number[];

/** Averages for one airport, each null when no weather station near it has them: afternoon highs in tenths of a °C, millimetres of rain and melted snow, and days with at least 1 mm of it. */
export type ClimateRow = [airport: string, high: Months | null, rain: Months | null, rainy: Months | null];

/** Raised when older code could no longer read the file. */
export const CLIMATE_FORMAT = 1;

export interface ClimateFile {
  format: number;
  license: string;
  source: string;
  /** The years averaged, first and last. */
  years: [number, number];
  /** When it was built, YYYY-MM-DD. */
  built: string;
  airports: ClimateRow[];
}

/** What the site says at /data/climate.json. */
export interface ClimateIndex {
  version: string;
  built: string;
  path: string;
  airports: number;
}

/** A typical month at one airport. Null is unknown. */
export interface Typical {
  /** Afternoon high, °C. */
  high: number | null;
  /** Millimetres in the month. */
  rain: number | null;
  /** Days with at least 1 mm. */
  rainy: number | null;
}

const UNKNOWN: Typical = { high: null, rain: null, rainy: null };

/** Whole degrees, as shown. A high is tested as it is shown, so that no 85 °F is turned away for being 85.3. */
export const fahrenheit = (celsius: number) => Math.round(celsius * 1.8 + 32);

/** The filters. Whole °F whatever unit someone reads, so that changing the unit never changes the places. */
export const WARM = { from: 65, to: 85 };
/** By how much falls, and not on how many days: that is known near far more airports. */
export const DRY = { rain: 40 };

/** What to look up. Made from null when the file is missing, is from another version or didn't load, and then everything is unknown. */
export class Climate {
  /** False when there is nothing to offer a filter for. */
  readonly there: boolean;
  readonly years: [number, number] | null;
  private readonly rows: Map<string, ClimateRow>;

  constructor(file: ClimateFile | null) {
    const good = file?.format === CLIMATE_FORMAT && Array.isArray(file.airports) && Array.isArray(file.years) ? file : null;
    this.rows = new Map(good?.airports.filter(Array.isArray).map((row) => [row[0], row]));
    this.there = this.rows.size > 0;
    this.years = good?.years ?? null;
  }

  /** `month` is 1 to 12. */
  at(airport: string, month: number): Typical {
    const row = this.rows.get(airport);
    if (!row) return UNKNOWN;
    const [high, rain, rainy] = [row[1], row[2], row[3]].map((months) => months?.[month - 1] ?? null);
    return { high: high == null ? null : high / 10, rain: rain ?? null, rainy: rainy ?? null };
  }
}

/** Null when there is no figure to tell by. */
export const isWarm = ({ high }: Typical): boolean | null => (high === null ? null : fahrenheit(high) >= WARM.from && fahrenheit(high) <= WARM.to);
export const isDry = ({ rain }: Typical): boolean | null => (rain === null ? null : Math.round(rain) <= DRY.rain);

/** Sorts places by what was asked of their weather. With nothing asked every one fits, so that picking a month alone changes nothing. */
export function byWeather<T>(places: T[], typical: (place: T) => Typical, asked: { warm?: boolean; dry?: boolean }): { fits: T[]; not: T[]; unknown: T[] } {
  const out = { fits: [] as T[], not: [] as T[], unknown: [] as T[] };
  for (const place of places) {
    const month = typical(place);
    const answers = [...(asked.warm ? [isWarm(month)] : []), ...(asked.dry ? [isDry(month)] : [])];
    // One clear no settles it, whatever else is unknown.
    out[answers.includes(false) ? "not" : answers.includes(null) ? "unknown" : "fits"].push(place);
  }
  return out;
}
