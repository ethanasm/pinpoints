// The way to Vacation Price Tracker with one flight to track, for the site and the app. Pure. What it can say is agreed with
// them in web/e2e/atlas/contract.json, and it never gives access to anything.
import type { Alliance } from "../../../shared/flights.ts";
import type { Airline, Airport, Leg } from "../flights/net.ts";
import { UNKNOWN } from "./unknown.ts";

/** Opens their app on a phone that has it, and their website anywhere else. */
export const TRACKER = "https://vacation-price-tracker.ethanasm.me/trips/new";
/** The only place they lead back to. */
const HOME = "https://pinpoints.ethanasm.me/";

/** One nonstop flight between two airports, `n` times a week or 0 when that isn't known. */
export interface Flight { from: Airport; to: Airport; n: number }

/** Each pair of airports once, without those where they would lose one end because they don't know the airport. Travelers stay in their order, and each one's flights go by how often they are. */
export function flightsOf(travelers: readonly (readonly { from: Airport; to: Airport; legs: readonly Leg[]; n: number }[])[]): Flight[] {
  const seen = new Set<string>();
  return travelers.flatMap((ways) => ways.filter((w) => w.legs.length && !UNKNOWN.has(w.from.code) && !UNKNOWN.has(w.to.code)).sort((a, b) => b.n - a.n).flatMap(({ from, to, n }) => {
    const key = `${from.code} ${to.code}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ from, to, n }];
  }));
}

export const question = (flights: readonly Flight[]) => `Which ${new Set(flights.map((f) => f.from.code)).size > 1 ? "departure" : "flight"} would you like to track?`;

export interface Asked {
  /** One airline or an alliance. With both, the airline says more. */
  airline?: Pick<Airline, "iata"> | undefined;
  alliance?: Alliance | "" | undefined;
  /** 1 to 12, or 0 for any. They only suggest it. */
  month?: number;
  /** What to come back to: the page's address from the question mark on, with all it says, such as both departures, the
   *  hotel programs and the filters. */
  back?: string;
}

/** `from` says which of ours it comes from, so that someone from the iPhone app is never sent to a website that sells. */
export function trackLink(from: "pinpoints" | "pinpoints_ios", flight: Pick<Flight, "from" | "to">, { airline, alliance, month, back }: Asked = {}): string {
  const query = new URLSearchParams({ from, type: "roundtrip", origin: flight.from.code, dest: flight.to.code });
  if (/^[A-Z0-9]{2}$/.test(airline?.iata ?? "")) query.set("airline", airline!.iata);
  else if (!airline && alliance) query.set("alliance", alliance);
  query.set("nonstop", "1");
  if (month) query.set("month", String(month).padStart(2, "0"));
  if (back) query.set("return_to", HOME + back);
  return `${TRACKER}?${query}`;
}
