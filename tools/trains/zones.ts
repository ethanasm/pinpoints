// What a station's clock says, for trains that cross time zones. Pure.
const ZONES: Record<string, string> = {
  GB: "Europe/London", IE: "Europe/Dublin", PT: "Europe/Lisbon", FI: "Europe/Helsinki", EE: "Europe/Tallinn", LV: "Europe/Riga", LT: "Europe/Vilnius",
  UA: "Europe/Kyiv", RO: "Europe/Bucharest", BG: "Europe/Sofia", GR: "Europe/Athens", BY: "Europe/Minsk", TR: "Europe/Istanbul", KR: "Asia/Seoul",
};

/** Zones of countries with one, by country, and Australia's by state. Everywhere else in the data keeps Central European Time. */
export function zoneOf(country: string, lat: number, lon: number): string | undefined {
  if (country === "AU") return lon < 129 ? "Australia/Perth" : lon < 141 ? "Australia/Adelaide" : lat > -28.2 ? "Australia/Brisbane" : "Australia/Sydney";
  if (country === "US" || country === "CA") return undefined;
  return ZONES[country] ?? "Europe/Paris";
}

/** Minutes ahead of UTC at noon UTC on a day. */
export function ahead(zone: string, day: string): number {
  const at = new Date(`${day}T12:00:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(at).map((p) => [p.type, Number(p.value)]));
  return (Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!) - at.getTime()) / 60_000;
}
