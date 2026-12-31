// The trains to show beside a flight: the way there by train, and the routes from where it lands. Pure.
import { fold } from "../../../shared/text.ts";
import type { Airport, Spot as Airports } from "../flights/net.ts";
import { distance } from "../side/globe.ts";
import { countryName, type Feed, type Net, type Spot, type Town } from "./net.ts";
import { carriers, footOf, markOf, routePage, throughWords, viewOfService } from "./page.ts";
import { servicesAt } from "./service.ts";
import { START, type View } from "./view.ts";
import { remarks, staleRemark, the, type Remark } from "./words.ts";

/** How far the station of an airport's own city can be, in kilometres, and that of another town when the city has none. */
const OWN = 80;
const OTHER = 50;
/** So near the airport, in kilometres, that a town by another name is the same place: Sevilla for Seville. */
const SAME = 12;
/** How many routes are listed, before the button to all of them. */
const MOST = 4;
/** Flights shorter than this, in kilometres, are ones a train could take the place of. */
const SHORT = 1000;

export interface TrainRow { key: string; name: string; sub: string; right: string; under?: string; go: View }
export interface TrainsThere {
  /** The way there by train. */
  way: TrainRow | undefined;
  /** The routes from the town it flies to. */
  from: { heading: string; rows: TrainRow[]; all: string; go: View } | undefined;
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
  const found = most(all.filter((x) => called(x, x.airport)), (x) => net.traffic(x.town)) ?? most(all.filter((x) => x.far < OTHER), (x) => net.traffic(x.town) / (1 + (x.far / 15) ** 2));
  if (!found) return undefined;
  const { town, airport, far } = found;
  const city = plain(airport.city);
  return { town, near: town.nearest || (called(found, airport) || far < SAME ? "" : city) };
}

/** What to say about a country whose timetable isn't here, or not all of it. */
function missing(net: Net, { country }: Airport): Remark[] {
  const cc = [...net.covered, ...net.stale].find((c) => countryName(c) === country);
  if (!cc) return [{ title: `We don't have train times for ${the(country)} yet.`, text: "There may be trains that aren't shown here." }];
  if (net.stale.has(cc)) return [staleRemark(country)];
  return net.everyPlace(cc) ? [] : [{ title: `Some trains in ${the(country)} are missing.`, text: net.gaps(cc).join(" ") }];
}

/** `day` is the weekday it is now, 0 for Monday. */
export function trainsThere(net: Net, from: Airports, to: Airports, day: number): TrainsThere {
  const [a, b] = [townAt(net, from), townAt(net, to)];
  const spot = (x: typeof a): Spot | undefined => x && net.spot(x.town.id);
  const [start, end] = [spot(a), spot(b)];
  const feeds = new Set<Feed>();
  const notes: Remark[] = [];

  let way: TrainRow | undefined;
  if (start && end && start.town !== end.town) {
    const go = { ...START, from: start.id, to: end.id };
    const page = routePage(net, start, end, go, day, "");
    if (page.compare) {
      const direct = net.rides(start, end);
      way = { key: "way", name: direct.length ? carriers({ rides: direct }) : "With one change", sub: `${start.label} to ${end.label}`, right: direct.length ? page.compare.right : "", under: page.compare.under, go };
      for (const f of page.feeds) feeds.add(f);
      notes.push(...page.remarks);
    }
  }
  if (!way && distance(from.airports[0]!, to.airports[0]!) < SHORT) notes.push(...missing(net, from.airports[0]!));

  let onward: TrainsThere["from"];
  const through = end ? servicesAt(net, end) : [];
  if (b && end && through.length) {
    // The ones with a name first, since the others only say where they end. Two kinds of train between the same ends are one line.
    const shown = [...through].sort((x, y) => Number(y.service.named) - Number(x.service.named)).filter((t, i, all) => all.findIndex((o) => o.service.name === t.service.name) === i).slice(0, MOST);
    const counted = net.covered.has(end.town.cc);
    onward = {
      heading: `Train routes from ${end.label}${b.near ? `, near ${b.near}` : ""}`, all: `See all trains from ${end.label}`, go: { ...START, from: end.id },
      rows: shown.map((t) => ({ key: markOf(t.service), ...throughWords(t, counted), go: viewOfService(t.service, "") })),
    };
    const own = [...new Set(shown.flatMap((t) => t.service.lines.flatMap((l) => l.feeds)))];
    for (const f of own) feeds.add(f);
    notes.push(...remarks(net, [end], own));
  } else notes.push(...missing(net, to.airports[0]!));

  return { way, from: onward, notes: [...new Map(notes.map((n) => [n.title, n])).values()], foot: footOf([...feeds]) };
}
