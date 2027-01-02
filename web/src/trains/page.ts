// What each search on the Trains side shows, but not how: the site and the iPhone app draw it their own way. Pure.
import type { ChainId } from "../../../shared/chains.ts";
import { pixelOn, STILL, TRAIN_STILLS } from "../../../shared/featured.ts";
import { NEAR_STATION, ringId } from "../../../shared/geo.ts";
import { BRITISH_WHOLE } from "../../../shared/trains.ts";
import { aChain, ofChain } from "../filter.ts";
import { colored, type Dot, type Place, type Scene } from "../side/scene.ts";
import { countryName, fastest, minutes, nearOf, nearTown, stopsBetween, stretches, weekly, type Change, type Company, type Destination, type Feed, type Net, type Ride, type Spot, type Station, type Town, type Trip } from "./net.ts";
import { isNamed, isWhole, serviceOf, servicesAt, servicesOf, whole as end, type Service } from "./service.ts";
import { START, type View } from "./view.ts";
import { clock, count, credit, day as dateOf, dayLater, fullDay, list, long, names, NO_BRIGHTLINE, NO_ITALY, often, remarks, staleRemark, the, WEEKDAYS, type Remark } from "./words.ts";

/** How long a trip takes, darkest first, as the map and the list group them. */
export const TIMES = [{ under: 120, name: "Under 2 hours", short: "Under 2h", color: "#083e47" }, { under: 240, name: "2 to 4 hours", short: "2 to 4h", color: "#2a8391" }, { under: 360, name: "4 to 6 hours", short: "4 to 6h", color: "#86bfc7" }, { under: Infinity, name: "Over 6 hours", short: "Over 6h", color: "#e3f1f2" }];
const timeOf = (d: Destination) => TIMES.findIndex((t) => d.best < t.under);

export interface Page {
  title: string;
  /** For a phone, where the search is already on screen above. */
  brief: string;
  /** What the page is called in the browser's tab, and the map aloud. */
  tab: string;
  scene: Scene;
  /** Where a tap on the map goes, if anywhere. */
  follow(id: string): View | undefined;
  /** The files it shows trains from. */
  feeds: Feed[];
  /** What to say about places and files that aren't complete. */
  remarks: Remark[];
  /** Some places are hidden by the hotel chain picked. */
  clear?: boolean;
  /** Says what the colours on the map mean. */
  legend?: boolean;
}

// --- The pieces of a page ---

/** A town on the map, at the station its trains use. */
const placeAt = (town: Town, at: Station): Place => ({ id: town.id, label: town.name, city: town.id, lat: at.lat, lon: at.lon });
const stationAt = (s: Station): Place => ({ id: s.town.id, label: s.label, city: s.id, lat: s.lat, lon: s.lon });
const linked = (track: Station[][]): [Place, Place][] => track.map(([p, q]) => [placeAt(p!.town, p!), placeAt(q!.town, q!)]);
const linesOf = (rides: Ride[]) => linked(stretches(rides));
const feedsOf = (rides: Ride[]) => [...new Set(rides.flatMap((r) => r.line.feeds))];
const byLabel = (x: Destination, y: Destination) => (x.town.name < y.town.name ? -1 : 1);

export const markOf = (s: Service) => `line:${s.company.id}:${s.id}`;
export const viewOfService = (s: Service, chain: View["chain"]): View => ({ ...START, company: s.company.id, line: s.id, chain });
/** The track of several routes, each stretch once, with the routes that use it. */
const trackOf = (services: Service[]) => ({ routes: together(services, "track"), fast: together(services, "fast") });
function together(services: Service[], which: "track" | "fast"): Scene["routes"] {
  const out = new Map<string, [Place, Place, { id: string; name: string }[]]>();
  for (const s of services) for (const [p, q] of s[which]) {
    const key = [p.id, q.id].sort().join(" ");
    const known = out.get(key) ?? [placeAt(p.town, p), placeAt(q.town, q), []];
    known[2].push({ id: markOf(s), name: s.name });
    out.set(key, known);
  }
  return [...out.values()];
}

/** Britain's file leaves out most companies' slow trains, so a count of theirs would mislead. */
const tellable = (company: Company, cc: string) => cc !== "GB" || BRITISH_WHOLE.has(company.name);
/** What to call a train: its own name, or else whose it is. */
export const trainName = (line: Ride["line"]) => (isNamed(line) ? line.kind : line.company.name);
/** Who goes there: the trains by name where they have one, and otherwise the companies. */
function carriers(d: Destination): string {
  const n = new Map<string, number>();
  for (const { line } of d.rides) { const name = trainName(line); n.set(name, (n.get(name) ?? 0) + line.runs.length); }
  return names([...n].sort((x, y) => y[1] - x[1]).map(([name]) => ({ name })));
}
/** Which places say most about a station: many trains, and not just the next town. */
const worth = (d: Destination) => d.n * Math.min(d.best, 150);
function busiestStation(from: Spot, rides: Ride[]): Station {
  const n = new Map<Station, number>();
  for (const { line, i } of rides) n.set(line.stops[i]!, (n.get(line.stops[i]!) ?? 0) + line.runs.length);
  return [...n].sort((x, y) => y[1] - x[1])[0]?.[0] ?? from.stations[0]!;
}

/** One route in a list. `company` says whose it is, where the list has several. */
export const serviceWords = (s: Service, company = false) => ({
  name: s.name, sub: [company && s.company.name, s.kind, s.named && s.endNames.join(" to "), !company && long(s.best), s.oneWay && "one way only"].filter(Boolean).join(", "),
});

const nonstop = (n: number) => (n ? count(n, "stop") : "Nonstop");
/** Tells one train of a day from the others. */
export const keyOf = (t: Trip) => `${t.leaves} ${t.line.stops[t.i]!.id} ${t.line.company.id} ${t.run.number} ${t.line.stops[t.j]!.id} ${t.arrives}`;
const leavesAt = (t: Trip) => clock(t.leaves, t.line.stops[t.i]!.ahead);
const arrivesAt = (t: Trip) => clock(t.arrives, t.line.stops[t.j]!.ahead);
const named = ({ line, run, also }: Trip) => [[line.kind, run.number].filter(Boolean).join(" "), ...also].join(" with ");
const within = (s: Station) => s.name || s.town.name;

/** One train of a day. `many` is whether its stations need saying, since others go between other ones. */
export const tripWords = (trip: Trip, many: boolean) => ({
  times: `${leavesAt(trip)} to ${arrivesAt(trip)}`, later: dayLater(trip.arrives, trip.line.stops[trip.j]!.ahead),
  sub: [named(trip), many && `${within(trip.line.stops[trip.i]!)} to ${within(trip.line.stops[trip.j]!)}`].filter(Boolean).join(", "),
  right: long(trip.arrives - trip.leaves), under: nonstop(stopsBetween(trip)),
});
export const tripLabel = (t: Trip) => `${leavesAt(t)}, ${t.line.stops[0]!.town.name} to ${t.line.stops[t.j]!.town.name}`;

export interface Stop {
  key: string;
  time: string;
  label: string;
  town: string;
  sub: string;
  /** Whether it is where the trip starts or ends. */
  end: boolean;
}
/** Every stop of one train, with the time at each. */
export function stopsOf({ line, i, j, leaves }: Trip, chain: View["chain"]): Stop[] {
  const start = leaves - line.leaves[i]!;
  return line.stops.slice(i, j + 1).map((s, n) => {
    const at = start + (n ? line.arrives[i + n]! : line.leaves[i]!);
    const end = !n || n === j - i;
    const only = end ? "" : line.use[i + n] === "1" ? "Get on only" : line.use[i + n] === "2" ? "Get off only" : "";
    return { key: `${n} ${s.id}`, time: clock(at, s.ahead), label: s.label, town: s.town.id, end, sub: [dayLater(at, s.ahead), only, chain && nearOf(s, chain) ? `${ofChain(nearOf(s, chain), chain)} nearby` : ""].filter(Boolean).join(", ") };
  });
}

/** A way there with one change. */
export function changeWords({ first, then, wait, total }: Change) {
  const [on, off] = [first.line.stops[first.j]!, then.line.stops[then.i]!];
  return {
    times: `${leavesAt(first)} to ${arrivesAt(then)}`, later: dayLater(then.arrives, then.line.stops[then.j]!.ahead), total: long(total),
    steps: [
      [leavesAt(first), `${first.line.company.name} ${named(first)} to ${on.label}, ${long(first.arrives - first.leaves)}`],
      [arrivesAt(first), on === off ? `${long(wait)} to change at ${on.label}` : `${long(wait)} to get to ${off.label}`],
      [leavesAt(then), `${then.line.company.name} ${named(then)} to ${then.line.stops[then.j]!.label}, ${long(then.arrives - then.leaves)}`],
    ] as [time: string, text: string][],
  };
}

/** The station whose hotels to show where a route ends, and the area on the hotel side that has them. */
export function hotelsAt(stations: Station[], chain: View["chain"]): { station: Station; area: string } | null {
  const station = stations.find((s) => nearOf(s, chain)) ?? stations.find((s) => nearOf(s, ""));
  return station ? { station, area: ringId({ ...station, reach: NEAR_STATION, code: "" }) } : null;
}

/** The countries whose trains are here, in words. */
export const coveredList = (net: Net) => list([...net.covered].map((cc) => the(countryName(cc))).sort((x, y) => x.replace("the ", "").localeCompare(y.replace("the ", ""), "en")));

/** What the trains on a page are, and who their timetables are from. */
export function footOf(feeds: Feed[]): string {
  const weeks = [...new Set(feeds.map((f) => f.week))].sort();
  return feeds.length ? `Long-distance trains only, in the ${weeks.length > 1 ? `weeks of ${dateOf(weeks[0]!)} to ${dateOf(weeks.at(-1)!)}` : `week of ${fullDay(weeks[0]!)}`}. Times are local. Check with the railway before you go. Timetables: ${credit(feeds)}.` : "";
}

/** The trains to draw over a still on the start screen, in its pixels, and the town they are from, if it is one town's. */
export function stillOf(net: Net, view: (typeof TRAIN_STILLS)[number]): { path: string; dots: [x: number, y: number][]; home: [x: number, y: number] | undefined } {
  const from = net.spot(view.from);
  const all = from ? net.destinations(from) : [];
  const own = from ? undefined : net.whole(view.company);
  const ends = own ? own.towns.map((t) => t.town.stations[0]!) : all.map((d) => d.stations[0]!);
  return {
    path: stretches(own ? own.lines.map(end) : all.flatMap((d) => d.rides)).map((ends) => `M${ends.map((s) => pixelOn(view, s.lat, s.lon).join(" ")).join("L")}`).join(""),
    dots: ends.map((s) => pixelOn(view, s.lat, s.lon)).filter(([x, y]) => x > 0 && y > 0 && x < STILL.width && y < STILL.height),
    home: from && pixelOn(view, from.stations[0]!.lat, from.stations[0]!.lon),
  };
}

// --- A place ---

export interface PlacePage extends Page {
  all: Destination[];
  /** Those with the chain picked. */
  picked: Destination[];
  /** Which list is open. */
  by: "place" | "route" | "station";
  /** The places by how long it takes, the busiest first in each. */
  groups: [name: string, list: Destination[]][];
  /** The routes through it, with trains a week that stop here, if its list is open. */
  through: { service: Service; n: number }[];
  /** Whether those can be counted. */
  counted: boolean;
  /** Its stations, with where their trains go. */
  own: { station: Station; to: Destination[] }[];
}

export function placePage(net: Net, from: Spot, view: View, all = net.destinations(from, view.company)): PlacePage {
  const { company: id, chain } = view;
  const company = net.companies.get(id);
  const picked = chain ? all.filter((d) => nearTown(d, chain)) : all;
  const by = company || !view.by || (view.by === "station" && from.stations.length < 2) ? "place" : view.by;
  const through = by === "route" ? servicesAt(net, from) : [];
  const [whole, counted] = [net.everyPlace(from.town.cc) && !net.noBrightline(from), net.covered.has(from.town.cc)];
  const own = from.stations.map((station) => ({ station, to: net.destinations(net.spot(station.id) ?? { ...from, stations: [station] }) })).filter((x) => x.to.length);
  const rides = all.flatMap((d) => d.rides);
  const n = count(all.length, "place");

  const groups = new Map<string, Destination[]>();
  for (const d of picked) { const name = d.night ? "Only overnight" : TIMES[timeOf(d)]!.name; groups.set(name, [...(groups.get(name) ?? []), d]); }
  const order = [...TIMES.map((t) => t.name), "Only overnight"];
  const most = Math.max(1, ...picked.map((d) => (chain ? nearTown(d, chain) : d.n)));
  const dots: Dot[] = [
    // Drawn from the longest trip to the shortest, so that the near ones are on top.
    ...picked.map((d) => ({ place: placeAt(d.town, d.stations[0]!), weight: Math.sqrt((chain ? nearTown(d, chain) : d.n) / most), ...(chain ? { note: String(nearTown(d, chain)) } : { color: TIMES[timeOf(d)]!.color }) })),
    ...(from.id === from.town.id ? [{ place: { ...placeAt(from.town, busiestStation(from, rides)), label: from.label }, weight: 1, main: true }] : from.stations.map((s) => ({ place: stationAt(s), weight: 1, main: true }))),
  ];
  // On Routes the map is of the routes, all the way to their ends, even the part that comes before this place.
  const stops = new Map<Town, Station>();
  for (const { service } of through) for (const s of service.stops) if (s.town !== from.town) stops.set(s.town, s);
  const lines: Scene = { key: `${from.id} ${id} route`, lines: true, ...trackOf(through.map((t) => t.service)), dots: [...[...stops].map(([town, s]) => ({ place: placeAt(town, s), weight: 0.3 })), ...dots.filter((d) => d.main)] };
  const title = by === "route" ? `${count(through.length, "route")} through ${from.label}` : by === "station" ? `${from.label} has ${count(own.length, "long-distance station")}`
    : chain ? `${picked.length} of ${n} have ${aChain(chain)} you can walk to`
      : !whole ? `Some of the places you can go from ${from.label}`
        : company ? `${company.name} goes to ${n} from ${from.label}` : `${n} by direct train from ${from.label}`;
  return {
    title,
    brief: by === "route" ? count(through.length, "route") : by === "station" ? count(own.length, "station") : chain ? title : whole ? `${n} by direct train` : "Some of its trains",
    tab: company ? `${company.name} from ${from.label}` : `Trains from ${from.label}`,
    clear: !!chain && by === "place", legend: !chain && by !== "route",
    feeds: feedsOf(rides), remarks: remarks(net, [from], feedsOf(rides)),
    follow(to) {
      const line = through.find((t) => markOf(t.service) === to);
      if (line) return viewOfService(line.service, chain);
      if (to === from.town.id) return undefined;
      return by === "route" && !all.some((d) => d.town.id === to) ? { ...START, from: to, chain } : { ...view, to, by: "" };
    },
    scene: by === "route" ? lines : { key: `${from.id} ${id}`, routes: linesOf(chain ? picked.flatMap((d) => d.rides) : rides), dots, ...colored(chain) },
    all, picked, by, through, counted, own: own.sort((x, y) => y.to.length - x.to.length),
    groups: [...groups].sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0])).map(([name, ds]) => [name, ds.sort((x, y) => (chain ? nearTown(y, chain) - nearTown(x, chain) : y.n - x.n) || byLabel(x, y))]),
  };
}

/** The row of one place that a train goes to from `from`. */
export const placeWords = (net: Net, from: Spot, d: Destination, chain: View["chain"]) => ({
  name: d.town.name, sub: carriers(d), right: chain ? ofChain(nearTown(d, chain), chain) : long(d.best), strong: true,
  under: chain ? long(d.best) : net.covered.has(from.town.cc) && net.covered.has(d.town.cc) && !net.near(from, net.spot(d.town.id)!) ? often(d.n) : "",
});
export const stationWords = ({ station, to }: PlacePage["own"][number]) => ({
  name: station.name, sub: `To ${[...to].sort((x, y) => worth(y) - worth(x)).slice(0, 3).map((d) => d.town.name).join(", ")}`, right: count(to.length, "place"),
});
export const throughWords = ({ service, n }: PlacePage["through"][number], counted: boolean) => ({ ...serviceWords(service, true), right: counted && isWhole(service) ? often(n) : "" });

// --- A route ---

export interface RoutePage extends Page {
  /** For the train beside the plane. Null when no way there was found. */
  compare: { right: string; under: string } | null;
  dayName: string;
  /** Direct trains by pair of stations, each with who runs them. */
  pairs: { key: string; heading: string; right: string; rows: { key: string; name: string; sub: string; right: string; under: string; service: Service }[] }[];
  /** Those of the day. */
  trips: Trip[];
  /** Whether what is here is all there is. */
  whole: boolean;
  /** Ways there with one change, when there is no direct train or hardly any. */
  ways: Change[];
  /** Whether other companies than the one picked go there without a change. */
  others: boolean;
  /** Where it ends, for the hotels there. */
  ends: Station[];
}

/** With fewer direct trains a week than this, the ways with a change are shown too. */
const RARE = 14;
/** The ways with a change that are worth showing beside the day's direct trains: none that one of those beats, that only gets off a direct train and onto the next one, or that takes twice as long. */
function besides(found: Change[], rides: Ride[], trips: Trip[]): Change[] {
  const own = new Set(rides.filter((r) => isNamed(r.line)).map((r) => r.line.kind));
  return found.filter((w) => w.total <= 2 * fastest(rides) && ![w.first, w.then].every((t) => own.has(t.line.kind)) && !trips.some((t) => t.leaves >= w.first.leaves && t.arrives <= w.then.arrives));
}
const waysOf = (net: Net, from: Spot, to: Spot, day: number, company: string) => net.oneChange(from, to, day, company);

/** `day` is the weekday to show, and `open` the train whose stops are listed. */
export function routePage(net: Net, from: Spot, to: Spot, view: View, day: number, open: string, ways = waysOf): RoutePage {
  const company = net.companies.get(view.company);
  const rides = net.rides(from, to, view.company);
  const whole = net.allDirect(from, to);
  const spots = [from, to];
  const tab = `${from.label} to ${to.label} by train`;
  const dayName = WEEKDAYS[day]!;
  return rides.length ? directPage() : changePage();

  function changePage(): RoutePage {
    const found = ways(net, from, to, day, view.company);
    const used = found.flatMap((w): Ride[] => [w.first, w.then]);
    const hubs = [...new Map(found.map((w) => [w.first.line.stops[w.first.j]!.town.id, w.first.line.stops[w.first.j]!])).values()];
    const who = company ? `${company.name} ` : "";
    return {
      title: whole ? `No direct ${who}trains from ${from.label} to ${to.label}` : `We don't have a direct ${who}train from ${from.label} to ${to.label}`,
      brief: whole ? `No direct ${who}trains` : `No direct ${who}train that we have`, tab, feeds: feedsOf(used), remarks: remarks(net, spots, feedsOf(used)),
      follow: (id) => (hubs.some((h) => h.town.id === id) ? { ...view, to: id, company: "" } : undefined),
      scene: { key: `${from.id}~${to.id} ${view.company} ${day}`, routes: linesOf(used), dots: [...hubs.filter((h) => !spots.some((s) => s.town === h.town)).map((h) => ({ place: placeAt(h.town, h), weight: 0.6 })), ...spots.map((s, i) => ({ place: { ...placeAt(s.town, s.stations.find((x) => used.some((r) => r.line.stops[i ? r.j : r.i] === x)) ?? s.stations[0]!), label: s.label }, weight: 1, main: true }))] },
      compare: found.length ? { right: "1 change", under: `from ${long(Math.min(...found.map((w) => w.total)))}` } : null,
      dayName, pairs: [], trips: [], whole, ways: found, others: !!company && net.rides(from, to).length > 0,
      ends: found.length ? [found[0]!.then.line.stops[found[0]!.then.j]!] : to.stations,
    };
  }

  function directPage(): RoutePage {
    // Whether each company's own trains at least are all here.
    const counted = net.covered.has(from.town.cc) && net.covered.has(to.town.cc) && !net.near(from, to);
    const n = weekly(rides);
    const trips = net.tripsOn(rides, day);
    const changes = n < RARE ? besides(ways(net, from, to, day, view.company), rides, trips) : [];
    const feeds = feedsOf([...rides, ...changes.flatMap((w): Ride[] => [w.first, w.then])]);
    const opened = trips.find((t) => keyOf(t) === open);
    // By pair of stations, then by company and kind.
    const pairs = new Map<string, Ride[]>();
    for (const r of rides) { const key = `${r.line.stops[r.i]!.id} ${r.line.stops[r.j]!.id}`; pairs.set(key, [...(pairs.get(key) ?? []), r]); }
    const sorted = [...pairs.values()].map((own) => ({ own, n: weekly(own) })).sort((x, y) => y.n - x.n);
    const firms = new Set(rides.map((r) => r.line.company)).size;
    const kinds = (own: Ride[]) => {
      const by = new Map<string, Ride[]>();
      for (const r of own) by.set(`${r.line.company.id} ${r.line.kind}`, [...(by.get(`${r.line.company.id} ${r.line.kind}`) ?? []), r]);
      return [...by.values()].map((own) => ({ own, n: weekly(own) })).sort((x, y) => y.n - x.n);
    };
    const [on, off] = [sorted[0]!.own[0]!.line.stops[sorted[0]!.own[0]!.i]!, sorted[0]!.own[0]!.line.stops[sorted[0]!.own[0]!.j]!];
    const ends = opened ? [opened.line.stops[opened.i]!, opened.line.stops[opened.j]!] : [on, off];
    const between = opened ? opened.line.stops.slice(opened.i + 1, opened.j) : [];
    return {
      title: company ? `${company.name} runs direct trains from ${from.label} to ${to.label}` : !whole ? `Some of the direct trains from ${from.label} to ${to.label}` : `${count(firms, "company runs", "companies run")} direct trains from ${from.label} to ${to.label}`,
      brief: whole ? `${n % 7 && n < 14 ? count(n, "direct train") + " a week" : `${often(n).replace(" a day", "").replace("about", "About")} direct train${n === 7 ? "" : "s"} a day`}` : "Direct trains",
      tab, feeds, remarks: remarks(net, spots, feeds),
      follow: () => undefined,
      scene: {
        key: `${from.id}~${to.id} ${view.company} ${opened ? open : ""}`, bold: !!opened, routes: linesOf(opened ? [opened] : rides),
        dots: [...between.filter((s) => s.town !== from.town && s.town !== to.town).map((s) => ({ place: placeAt(s.town, s), weight: 0.3 })), ...ends.map((s, i) => ({ place: { ...placeAt(s.town, s), label: spots[i]!.town.name }, weight: 1, main: true }))],
      },
      compare: { right: whole ? often(n) : "Direct", under: `from ${long(fastest(rides))}` },
      dayName, trips, whole, ways: changes, others: false, ends: sorted.map(({ own }) => own[0]!.line.stops[own[0]!.j]!),
      pairs: sorted.map(({ own, n }) => {
        const [x, y] = [own[0]!.line.stops[own[0]!.i]!, own[0]!.line.stops[own[0]!.j]!];
        const rows = kinds(own);
        return {
          key: `${x.id} ${y.id}`, heading: sorted.length > 1 || x.name || y.name ? `${x.label} to ${y.label}` : "Who runs it", right: whole && rows.length > 1 ? often(n) : "",
          rows: rows.map(({ own, n }) => {
            const { line } = own[0]!;
            const stops = own.map(stopsBetween);
            const [few, many] = [Math.min(...stops), Math.max(...stops)];
            return {
              key: `${line.company.id} ${line.kind}`, name: line.kind, sub: [line.kind !== line.company.name && line.company.name, few === many ? nonstop(few) : few ? `${few} to ${many} stops` : `Up to ${count(many, "stop")}`].filter(Boolean).join(". "),
              right: counted ? often(n) : "", under: `from ${long(Math.min(...own.map(minutes)))}`, service: serviceOf(net, own.reduce((x, y) => (y.line.runs.length > x.line.runs.length ? y : x)).line),
            };
          }),
        };
      }),
    };
  }
}

// --- A company ---

export interface CompanyPage extends Page {
  company: Company;
  services: Service[];
  listed: "route" | "place";
  /** How many towns it goes to, in words. */
  places: string;
  /** Those with the chain picked, in the order to list them. */
  picked: { town: Town; places: number }[];
}
const nearest = (town: Town, chain: View["chain"]) => Math.max(...town.stations.map((s) => nearOf(s, chain)));

export function companyPage(net: Net, id: string, { chain, by }: View): CompanyPage {
  const company = net.companies.get(id)!;
  const { towns, lines } = net.whole(id);
  const services = servicesOf(net, id);
  const listed = by === "place" || chain ? "place" : "route";
  const picked = chain ? towns.filter(({ town }) => nearest(town, chain)).sort((x, y) => nearest(y.town, chain) - nearest(x.town, chain)) : towns;
  const most = Math.max(1, ...picked.map((t) => (chain ? nearest(t.town, chain) : t.places)));
  const at = new Map<Town, Station>();
  for (const { stops } of lines) for (const s of stops) if (!at.has(s.town)) at.set(s.town, s);
  const spots = [...new Map(towns.map(({ town }) => [town.cc, town])).values()].map((town) => net.spot(town.id)!);
  const home = spots[0]!.town.cc;
  const places = count(towns.length, "place");
  const feeds = feedsOf(lines.map(end));
  return {
    title: chain ? `${picked.length} of ${company.name}'s ${places} have ${aChain(chain)} you can walk to` : net.partly(company) ? `Some of the ${listed === "place" ? "places" : "routes"} of ${company.name}` : listed === "place" ? `${company.name} goes to ${places}` : `${company.name} runs ${count(services.length, "route")}`,
    brief: chain ? `${picked.length} of ${places} have ${aChain(chain)}` : net.partly(company) ? `Some of its ${listed === "place" ? "places" : "routes"}` : listed === "place" ? places : count(services.length, "route"),
    tab: `${company.name} trains`, clear: !!chain, feeds,
    // Only the railway's own remarks: it isn't about every country it reaches.
    remarks: [
      ...(net.partly(company) ? [{ title: `${company.name}'s trains in Italy aren't included.`, text: "We don't have Italy's own timetable, only its trains in France." }] : []),
      ...remarks(net, spots.filter((s) => s.town.cc === home && (!net.covered.has(s.town.cc) || !tellable(company, home))), feeds),
    ],
    follow: (to) => { const s = services.find((x) => markOf(x) === to); return s ? viewOfService(s, chain) : { ...START, company: id, from: to, chain }; },
    scene: { key: id, lines: listed === "route", ...trackOf(services), dots: picked.map(({ town, places }) => ({ place: placeAt(town, at.get(town)!), weight: Math.sqrt((chain ? nearest(town, chain) : places) / most), ...(chain && { note: String(nearest(town, chain)) }) })), ...colored(chain) },
    company, services, listed, places, picked,
  };
}
export const townWords = ({ town, places }: CompanyPage["picked"][number], chain: View["chain"]) => ({
  name: town.name, ...(chain ? { right: ofChain(nearest(town, chain), chain), under: count(places, "place"), strong: true } : { right: count(places, "place") }),
});

// --- One route of a company ---

export interface ServicePage extends Page {
  service: Service;
  /** Its name, its ends, how often and how long. */
  facts: [what: string, value: string][];
  tips: string[];
  /** Whether its trains the other way are shown, and whether there are any both ways. */
  back: boolean;
  both: boolean;
  /** The weekday shown, and how many trains there are on each. */
  day: number;
  runs: number[];
  trips: Trip[];
  /** The one whose stops are listed. */
  trip: Trip | undefined;
  /** What to say on a day without one. */
  none: string;
}

/** Which way its trains go, for what is saved: "Amtrak, to Seattle". */
export const wayOf = (firm: string, { both, back, service }: ServicePage) => (both ? `${firm}, to ${service.ends[back ? 0 : 1].name}` : firm);

/** `today` is the weekday it is now, and `open` the train picked. */
export function servicePage(net: Net, service: Service, view: View, today: number, open: string): ServicePage {
  const { chain } = view;
  const { company, ends } = service;
  const [out, home] = service.ways;
  const back = (view.back && !!home.length) || !out.length;
  const rides = (back ? home : out).map(end);
  const days = WEEKDAYS.map((_, i) => net.tripsOn(rides, i));
  // Today, or the next day it runs.
  const day = view.day >= 0 ? view.day : ([0, 1, 2, 3, 4, 5, 6].map((n) => (today + n) % 7).find((d) => days[d]!.length) ?? today);
  const trips = days[day]!;
  const goes = (t: Trip) => ends.every((town) => t.line.stops.some((s) => s.town === town));
  // Without a choice, one that goes all the way, and of those the one with most stops.
  const trip = trips.find((t) => keyOf(t) === open) ?? [...trips].sort((x, y) => Number(goes(y)) - Number(goes(x)) || y.j - x.j)[0];
  const own = isWhole(service);
  const towns = new Map<Town, Station>();
  for (const s of trip?.line.stops ?? []) towns.set(s.town, s);
  const calls = new Set(towns.keys());
  for (const s of service.stops) if (!towns.has(s.town)) towns.set(s.town, s);
  const spots = [ends[0], ends[1]].map((t) => net.spot(t.id)!);
  const name = service.named ? service.name : `${company.name}, ${service.name}`;
  const capital = (text: string) => text.replace(/^a/, "A");
  return {
    title: name, brief: name, tab: service.named ? `${service.name}, ${company.name}` : `${name} by train`, feeds: feedsOf(rides),
    // About Italy only when this route could go on into it.
    remarks: [...remarks(net, own ? spots.filter((s) => s.town.cc !== "GB") : spots, feedsOf(rides)).filter((r) => r !== NO_ITALY), ...(ends.some(net.atItaly) ? [NO_ITALY] : [])],
    follow: (from) => ({ ...START, from, chain }),
    scene: {
      key: markOf(service), bold: true, routes: linked(service.track), fast: linked(service.fast), ...colored(chain),
      dots: [...towns].map(([town, s]) => ({ place: placeAt(town, s), weight: calls.has(town) ? 0.4 : 0.1, main: ends.includes(town), ...(chain && nearOf(s, chain) ? { note: String(nearOf(s, chain)) } : {}) })),
    },
    service, back, both: !!out.length && !!home.length, day, runs: days.map((d) => d.length), trips, trip,
    facts: [[service.kind || (service.named ? company.name : "Train"), service.endNames.join(" to ")], ...(own ? [[service.oneWay ? "One way only" : "Each way", often(service.n)] as [string, string]] : []), ["End to end", long(service.best)]],
    tips: [
      ...(own && service.through < service.total ? [service.named ? `${service.through ? capital(often(service.through)) : "None"} of them go the whole way.` : `${capital(often(service.total))} counting those that only go part of the way.`] : []),
      ...(service.also.length ? [`Some of its trains start or end in ${list(service.also.slice(0, 4).map((t) => t.name))}.`] : []),
    ],
    none: `It doesn't run to ${(back ? ends[0] : ends[1]).name} on a ${WEEKDAYS[day]}. Pick another day.`,
  };
}

// --- A place we have nothing for ---

/** Where only Brightline stops. */
const BRIGHTLINE_ONLY = /^(Aventura|Boca Raton)$/;
/** A place with no trains here, told apart by whether its country's timetables are all here, so that it has none. `only` says which railway without a timetable here stops there. */
export interface Lost { id: string; name: string; country: string; cc: string; whole: boolean; only?: Remark }

/** `place` is one the hotels know. */
export function lostOf(net: Net, place: { id: string; name: string; kind: string; where: string; box?: unknown } | undefined): Lost | undefined {
  if (!place || place.box) return undefined;
  const country = place.kind === "country" ? place.name : place.where.split(", ").at(-1)!;
  const cc = [...net.covered, ...net.stale].find((cc) => countryName(cc) === country) ?? "";
  const only = cc === "US" && !net.brightline && place.where.startsWith("Florida") && BRIGHTLINE_ONLY.test(place.name);
  return { id: place.id, name: place.name, country, cc, whole: net.everyPlace(cc) && !only, ...(only && { only: NO_BRIGHTLINE }) };
}

/** It never says there are no trains, only that we don't have them. */
export function lostPage(net: Net, lost: Lost): Page & { note: Remark; hotels: boolean; where: string } {
  const own = lost.name === lost.country;
  const stale = net.stale.has(lost.cc);
  return {
    title: lost.whole ? `No long-distance trains from ${lost.name} in our data` : stale ? `We can't show trains from ${the(lost.name)} right now` : own ? `We don't have train data for ${the(lost.country)} yet` : `We can't show trains from ${lost.name} yet`,
    brief: lost.whole ? "No long-distance trains here" : stale ? "No train data right now" : "No train data here yet", tab: `Trains from ${lost.name}`, feeds: [], remarks: [], follow: () => undefined,
    scene: { key: lost.id, routes: [], dots: [] },
    note: lost.whole ? { title: "Only long-distance trains are here.", text: `${lost.name} may still have local ones, or a station in the next town.` }
      : stale ? staleRemark(lost.country) : lost.only ?? (net.covered.has(lost.cc) ? { title: `Some trains in ${the(lost.country)} are missing.`, text: net.gaps(lost.cc).join(" ") }
          : { title: own ? "There may well be plenty of trains." : `We don't have train data for ${the(lost.country)} yet.`, text: `${own ? "" : "There may well be plenty of trains. "}We just haven't found a timetable we're allowed to publish.` }),
    hotels: !own, where: `${coveredList(net)}, and the trains from there into the countries next door.`,
  };
}
