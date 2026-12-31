// The trains to show beside a flight: those between the same two cities, and no others. Pure.
import { fold } from "../../../shared/text.ts";
import type { Airport, Spot as Airports } from "../flights/net.ts";
import { distance } from "../side/globe.ts";
import { countryName, fastest, weekly, type Change, type Net, type Spot, type Town } from "./net.ts";
import { footOf, routePage, trainName, type RoutePage } from "./page.ts";
import { START, type View } from "./view.ts";
import { long, often, partRemark, remarks, staleRemark, the, WEEKDAYS, type Remark } from "./words.ts";

/** How far the station of an airport's own city can be, in kilometres, and that of another town when the city has none. */
const OWN = 80;
const OTHER = 50;
/** So near the airport, in kilometres, that a town by another name is the same place: Sevilla for Seville. */
const SAME = 12;
/** Airports whose nearest town with trains is over the water. */
const ISLAND = new Set(["ISP"]);
/** How many trains are listed that go straight there, and how many ways with a change. */
const MOST = 4;
const CHANGES = 2;
/** Flights shorter than this, in kilometres, are ones a train could take the place of. */
const SHORT = 1000;
/** A way with a change that is slower than this, in kilometres an hour as the crow flies, goes so far round that nobody would take it: Dallas to Houston in 70 hours. */
const SLOW = 20;

export interface TrainRow { key: string; name: string; sub: string; right: string; under: string; go: View }
export interface TrainsThere {
  heading: string;
  /** Each train that goes there, and then the best ways with one change. */
  rows: TrainRow[];
  /** What isn't here, so that nothing shown reads as "no trains". */
  notes: Remark[];
  /** Whose timetables these are. */
  foot: string;
}

/** "Birmingham" for "Birmingham, England". */
const plain = (city: string) => city.split(/, | \(/)[0]!;

/** The town whose trains someone at an airport would take: its own city's, or else the one nearby with the most trains for how far it is. */
export function townAt(net: Net, { airports }: Airports): { town: Town; near: string } | undefined {
  const all = airports.flatMap((airport) => [...net.towns.values()].map((town) => ({ airport, town, far: Math.min(...town.stations.map((s) => distance(airport, s))) })).filter((x) => x.far < OWN));
  const called = ({ town }: { town: Town }, { city }: Airport) => [town.name, town.nearest, ...town.alias].some((name) => name && fold(name) === fold(plain(city)));
  const most = (list: typeof all, worth: (x: (typeof all)[number]) => number) => list.reduce<(typeof all)[number] | undefined>((a, b) => (a && worth(a) >= worth(b) ? a : b), undefined);
  const own = most(all.filter((x) => called(x, x.airport)), (x) => net.traffic(x.town));
  if (own) return { town: own.town, near: own.town.nearest };
  const other = most(all.filter((x) => x.far < OTHER && !ISLAND.has(x.airport.code)), (x) => net.traffic(x.town) / (1 + (x.far / 15) ** 2));
  if (!other) return undefined;
  // By the airport's own name: Skavsta is sold as Stockholm and is nowhere near it.
  const { town, airport, far } = other;
  return { town, near: far < SAME && (town.country === airport.country || codeOf(net, airport)) ? "" : plain(airport.label) };
}

/** The code of an airport's country, if its own timetable is here or was. */
const codeOf = (net: Net, { country }: Airport) => [...net.covered, ...net.stale].find((c) => countryName(c) === country);

/** The two trains of a way with a change. */
const both = ({ first, then }: Change) => { const [x, y] = [trainName(first.line), trainName(then.line)]; return x === y ? `${x} with a change` : `${x}, then ${y}`; };
function grouped<T>(all: T[], key: (x: T) => string): Map<string, T[]> {
  const by = new Map<string, T[]>();
  for (const x of all) by.set(key(x), [...(by.get(key(x)) ?? []), x]);
  return by;
}
const once = (notes: Remark[]) => [...new Map(notes.map((n) => [n.title, n])).values()];

/** What to say about a country whose timetable isn't here, or not all of it. */
function missing(net: Net, airport: Airport): Remark[] {
  const { country } = airport;
  const cc = codeOf(net, airport);
  if (!cc) return [...net.towns.values()].some((t) => t.country === country) ? [partRemark(country)] : [{ title: `We don't have train times for ${the(country)} yet.`, text: "There may be trains that aren't shown here." }];
  if (net.stale.has(cc)) return [staleRemark(country)];
  return net.complete(cc) ? [] : [{ title: `Some trains in ${the(country)} are missing.`, text: net.gaps(cc).join(" ") }];
}

/** `day` is the weekday it is now, 0 for Monday. */
export function trainsThere(net: Net, from: Airports, to: Airports, day: number): TrainsThere {
  const [a, b] = [townAt(net, from), townAt(net, to)];
  const spot = (x: typeof a): Spot | undefined => x && net.spot(x.town.id);
  const [start, end] = [spot(a), spot(b)];
  const [out, back] = [from.airports[0]!, to.airports[0]!];
  const straight = distance(out, back);
  const called = (x: typeof a, airport: Airport) => x?.near || x?.town.name || plain(airport.city);
  const heading = `Trains from ${called(a, out)} to ${called(b, back)}`;
  if (!start || !end) return { heading, rows: [], notes: once(straight < SHORT ? [...missing(net, out), ...missing(net, back)] : []), foot: "" };
  if (start.town === end.town) return { heading, rows: [], notes: [], foot: "" };

  const go: View = { ...START, from: start.id, to: end.id };
  const rides = net.rides(start, end);
  // Trains with a change can meet on some days only, so this looks for the next day that has a way.
  const quick = (page: RoutePage) => page.ways.filter((w) => straight / (w.total / 60) >= SLOW).sort((x, y) => x.total - y.total);
  let [page, on] = [routePage(net, start, end, go, day, ""), day];
  for (let n = 1; n < 7 && !rides.length && !quick(page).length; n++) page = routePage(net, start, end, go, (on = (day + n) % 7), "");

  const ends = [a!.near && `from ${start.label}`, b!.near && `to ${end.label}`].filter(Boolean).join(" ");
  const direct = [...grouped(rides, (r) => trainName(r.line))].map(([name, own]) => ({ name, own, n: weekly(own) })).sort((x, y) => y.n - x.n).slice(0, MOST).map(({ name, own, n }): TrainRow => {
    const { company } = own[0]!.line;
    const how = ["direct", ends].filter(Boolean).join(" ");
    return { key: name, name, sub: company.name === name ? how.replace("d", "D") : `${company.name}, ${how}`, right: page.whole ? often(n) : "", under: `from ${long(fastest(own))}`, go };
  });
  const changes = [...grouped(quick(page), both)].slice(0, CHANGES).map(([name, [w]]): TrainRow => (
    { key: name, name, sub: `${ends && !direct.length ? `${ends.replace(/^./, (c) => c.toUpperCase())}. ` : ""}Change in ${w!.first.line.stops[w!.first.j]!.town.name}, on a ${WEEKDAYS[on]}`, right: "1 change", under: long(w!.total), go: { ...go, day: on } }));
  const rows = [...direct, ...changes];
  if (rows.length) return { heading, rows, notes: once(page.remarks), foot: footOf(page.feeds) };
  if (straight >= SHORT && out.country !== back.country) return { heading, rows, notes: [], foot: "" };
  const none = { title: "We didn't find a train there, direct or with one change.", text: "It may take two, or a night on the way." };
  return { heading, rows, notes: once([none, ...(net.allDirect(start, end) ? [] : remarks(net, [start, end], []))]), foot: "" };
}
