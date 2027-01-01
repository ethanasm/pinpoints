// What the flights and trains say about something saved. Apart from saved.ts, so that a page with only the button doesn't
// download what the lists need.
import type { Net as Flights } from "./flights/net.ts";
import { airlinePage, airportPage, routePage as flightRoute } from "./flights/page.ts";
import { readFlights } from "./flights/view.ts";
import { age } from "./flights/words.ts";
import type { Net as Trains } from "./trains/net.ts";
import { companyPage, placePage, routePage as trainRoute } from "./trains/page.ts";
import { servicesOf } from "./trains/service.ts";
import { readTrains } from "./trains/view.ts";
import { weekday } from "./trains/words.ts";

/** What the data says about it now, "" for nothing worth saying, or null when it isn't in there any more. */
export function flightLine(net: Flights, at: string, now = Date.now()): string | null {
  const view = readFlights(at);
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  if (age(net.to, now) === "gone") return "";
  if ((view.from && !from) || (view.to && !to) || (view.airline && !net.airlines.get(view.airline))) return null;
  return (from && to ? flightRoute(net, from, to, view) : from ? airportPage(net, from, view) : airlinePage(net, view.airline, view)).brief;
}

export function trainLine(net: Trains, at: string): string | null {
  const view = readTrains(at);
  const [from, to, company] = [net.spot(view.from), net.spot(view.to), net.companies.get(view.company)];
  if ((view.from && !from) || (view.to && !to) || (view.company && !company)) return null;
  if (view.line) return servicesOf(net, view.company).some((s) => s.id === view.line) ? company!.name : null;
  const { brief } = from && to ? trainRoute(net, from, to, view, weekday(), "") : from ? placePage(net, from, view) : companyPage(net, view.company, view);
  // "Some of its routes" is for under a heading that says whose.
  return brief.startsWith("Some of") ? "" : brief;
}
