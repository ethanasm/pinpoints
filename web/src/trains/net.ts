// The network of trains: what runs from every town, when, and how to get there with one change.
// Pure once loaded, so it can be tested without a page.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import type { LinesFile, TownsFile } from "../../../shared/packed.ts";
import { km } from "../../../shared/geo.ts";
import { fold, slug, townId } from "../../../shared/text.ts";
import { aging, BRITISH_WHOLE, daysIn, later, tooOld } from "../../../shared/trains.ts";

export interface Station {
  id: string;
  town: Town;
  /** "Gare de Lyon", or "" when the town has only this one. */
  name: string;
  /** "Paris Gare de Lyon". */
  label: string;
  lat: number;
  lon: number;
  /** Minutes its clock is ahead of UTC. */
  ahead: number;
  /** Hotels of each chain within a mile, in the order of CHAINS. */
  near: number[];
}

export interface Town {
  id: string;
  name: string;
  where: string;
  /** Country code, and its name. */
  cc: string;
  country: string;
  alias: string[];
  /** The bigger city it is the nearest station to. */
  nearest: string;
  stations: Station[];
}

export interface Company {
  id: string;
  name: string;
}

/** Trains with the same stops and the same times between them. */
export interface Line {
  /** The files it came from. */
  feeds: Feed[];
  company: Company;
  kind: string;
  stops: Station[];
  /** Minutes after the first departure. */
  arrives: number[];
  leaves: number[];
  /** Where people can get on and off, as in shared/trains.ts, or "" for everywhere. */
  use: string;
  runs: Run[];
}
export interface Run { leaves: number; days: number; number: string }

export type Feed = Omit<LinesFile, "trains">;

/** A town, or one station of it. */
export interface Spot {
  id: string;
  label: string;
  town: Town;
  stations: Station[];
}

/** One stretch of a line that someone could ride: from stop `i` to stop `j`. */
export interface Ride { line: Line; i: number; j: number }

export interface Destination {
  town: Town;
  rides: Ride[];
  /** Trains a week, and the fastest in minutes. */
  n: number;
  best: number;
  companies: Company[];
  /** Every train there runs through the night. */
  night: boolean;
  /** The stations trains from here stop at, the busiest first. */
  stations: Station[];
}

/** One train on one day. Times are minutes after midnight UTC on that day, so the clock at a station is those plus its `ahead`. */
export interface Trip extends Ride { run: Run; leaves: number; arrives: number; /** Kinds of train coupled to it, such as an ICE and a TGV out of Paris. */ also: string[] }

export interface Change { first: Trip; then: Trip; wait: number; total: number }

const DAY = 1440;
const names = new Intl.DisplayNames("en", { type: "region", style: "short", fallback: "code" });
const COUNTRY: Record<string, string> = { US: "United States", GB: "United Kingdom", BA: "Bosnia", KR: "South Korea" };
export const countryName = (cc: string) => COUNTRY[cc] ?? names.of(cc) ?? cc;

/** Railways with no timetable we may use, by country. */
const MISSING: Record<string, string> = {
  ES: "iryo and Ouigo trains aren't included.",
  AU: "Queensland's long-distance trains, the Ghan and the Indian Pacific aren't included.",
};

/** Files for one railway, not for the country they come from. */
const ONE_RAILWAY = new Set(["eurostar", "trenitalia-fr", "renfe-fr", "italo", "brightline", "overland", "joined"]);

/** Towns with trains into Italy that only its own timetable has in full. Swiss ones aren't listed, since most have some. */
const INTO_ITALY = new Set(["frankfurt-de", "mannheim-de", "karlsruhe-de", "freiburg-im-breisgau-de", "ringsheim-de", "lyon-fr"]);

const canBoard = (line: Line, i: number) => line.use[i] !== "2";
const canLeave = (line: Line, j: number) => line.use[j] !== "1";
const length = ({ line, i, j }: Ride) => line.arrives[j]! - line.leaves[i]!;

export class Net {
  readonly towns = new Map<string, Town>();
  readonly stations = new Map<string, Station>();
  /** Those in the order the files count them in. */
  readonly all: Station[] = [];
  readonly companies = new Map<string, Company>();
  readonly today: string;
  readonly feeds: Feed[] = [];
  readonly lines: Line[] = [];
  /** Countries whose own timetable is here. Trains from others show only as far as they cross into one. */
  readonly covered = new Set<string>();
  /** Countries whose own timetable is hidden because it hasn't been updated for too long. */
  readonly stale = new Set<string>();
  /** Towns on a train into Italy, and the last ones before its border, when Italy's own timetable isn't here. */
  private toItaly = new Set<Town>();
  private border = new Set<Town>();
  private through = new Map<Station, Line[]>();
  /** How many trains a week stop at each station, those that start or end there twice. */
  private busy = new Map<Station, number>();

  constructor(file: TownsFile, files: LinesFile[], today: string) {
    this.today = today;
    const { all } = this;
    for (const [own, name, where, cc, alias, stops, nearest] of file.towns) {
      const id = own || townId(name, cc);
      const town: Town = { id, name, where, cc, country: cc ? countryName(cc) : "", alias, nearest: nearest ?? "", stations: [] };
      for (const [called, lat, lon, ahead, near] of stops) {
        let sid = `${id}.${slug(called) || "station"}`;
        while (this.stations.has(sid)) sid += "-2";
        const station: Station = { id: sid, town, name: stops.length > 1 ? called || "main station" : called, label: !called ? name : ` ${fold(called)} `.includes(` ${fold(name)} `) ? called : `${name} ${called}`, lat, lon, ahead, near: near ?? CHAINS.map(() => 0) };
        town.stations.push(station);
        this.stations.set(sid, station);
        all.push(station);
      }
      this.towns.set(id, town);
    }
    const fresh = files.filter((f) => !tooOld(f, today));
    const feeds = new Map(fresh.map(({ trains: _, ...feed }) => [feed.id, feed]));
    for (const { trains, ...feed } of fresh) {
      if (feed.id !== "joined") this.feeds.push(feed);
      if (!ONE_RAILWAY.has(feed.id)) this.covered.add(feed.country);
      for (const [railway, kind, steps, times, runs, use, parts] of trains) {
        // Without one of its halves, a train that was put together can't be vouched for.
        const from = parts ? parts.flatMap((p) => feeds.get(p) ?? []) : [feeds.get(feed.id)!];
        if (parts && from.length < parts.length) continue;
        let at = 0;
        const stops = steps.map((step) => all[(at += step)]!);
        const [arrives, leaves] = [[0], [0]];
        for (let i = 1; i < stops.length; i++) {
          arrives.push(leaves[i - 1]! + times[2 * i - 2]!);
          leaves.push(arrives[i]! + (times[2 * i - 1] ?? 0));
        }
        const id = slug(railway);
        const company = this.companies.get(id) ?? { id, name: railway };
        this.companies.set(id, company);
        const line: Line = { feeds: from, company, kind, stops, arrives, leaves, use, runs: runs.map(([l, days, number]) => ({ leaves: l, days, number })) };
        this.lines.push(line);
        const week = perWeek(line);
        stops.forEach((s, i) => this.busy.set(s, (this.busy.get(s) ?? 0) + (i && i < stops.length - 1 ? week : 2 * week)));
        for (const stop of new Set(stops)) {
          const list = this.through.get(stop);
          if (list) list.push(line);
          else this.through.set(stop, [line]);
        }
      }
    }
    // Hidden here, or already left out when the site was built.
    const old = [...files.filter((f) => tooOld(f, today)).map((f) => [f.id, f.country] as const), ...(file.old ?? [])];
    for (const [id, country] of old) if (!ONE_RAILWAY.has(id) && !this.covered.has(country)) this.stale.add(country);
    if (!this.covered.has("IT")) for (const { stops } of this.lines) if (stops.some((s) => s.town.cc === "IT")) stops.forEach((stop, i) => {
      if (stop.town.cc === "IT") return;
      this.toItaly.add(stop.town);
      // Some trains stop nowhere for hours before the border, so the next stop has to be near as well.
      if ([stops[i - 1], stops[i + 1]].some((next) => next?.town.cc === "IT" && km(stop, next) < 80)) this.border.add(stop.town);
    });
    // Towns that no train left here stops in.
    for (const [id, town] of this.towns) if (!town.stations.some((s) => this.through.has(s))) this.towns.delete(id);
  }

  /** What a country's timetables leave out, in words. */
  gaps(cc: string): string[] {
    return [MISSING[cc] ?? "", cc === "AU" && !this.feeds.some((f) => f.id === "nsw") ? "Neither are trains run by New South Wales." : ""].filter(Boolean);
  }
  /** British places so near each other that most trains between them could be local ones, which aren't here. Thameslink's reach furthest, to Peterborough. */
  readonly near = (from: Spot, to: Spot) => from.town.cc === "GB" && to.town.cc === "GB" && from.stations.some((a) => to.stations.some((b) => km(a, b) < 130));
  /** Whether slow trains could run between two British places that aren't here: unless every train that is belongs to a company whose trains all are. */
  readonly slower = (from: Spot, to: Spot): boolean => {
    if (from.town.cc !== "GB" || to.town.cc !== "GB") return false;
    const rides = this.rides(from, to);
    // Both ways, since a company whose slow trains are missing one way has them the other way too.
    return !rides.length || this.near(from, to) || [...rides, ...this.rides(to, from)].some((r) => !BRITISH_WHOLE.has(r.line.company.name));
  };
  /** Places in Florida, where Brightline runs, when its trains aren't here. */
  readonly noBrightline = ({ town }: Spot) => town.cc === "US" && town.where === "Florida" && !this.brightline;
  get brightline() { return this.feeds.some((f) => f.id === "brightline"); }
  /** Whether trains from here go on into Italy, whose own timetable isn't here, so that some could be missing. */
  readonly noItaly = ({ town }: Spot) => !this.covered.has("IT") && (this.toItaly.has(town) || town.cc === "CH" || INTO_ITALY.has(town.id));
  /** Whether a route that ends here could go on into Italy. */
  readonly atItaly = (town: Town) => this.border.has(town);
  /** Trains between Germany and Italy by way of Switzerland are only whole with Italy's timetable, and without it nothing in the files says which German towns they serve. */
  readonly noTransit = (from: Spot, to: Spot) => [from.town.cc, to.town.cc].sort().join() === "CH,DE" && this.toItaly.has((from.town.cc === "CH" ? from : to).town);
  /** Whether only a few of a railway's trains are here: Trenitalia's in France, without those in Italy. */
  readonly partly = (company: Company) => company.id === "trenitalia" && !this.covered.has("IT");
  /** Whether the direct trains here between two places are all there are. */
  readonly allDirect = (from: Spot, to: Spot) => this.complete(from.town.cc) && this.complete(to.town.cc) && !this.slower(from, to) && !(this.noBrightline(from) && this.noBrightline(to)) && !this.noTransit(from, to);

  /** Whether every long-distance train there should be here, so that none here means there is none. */
  readonly complete = (cc: string) => this.covered.has(cc) && !this.gaps(cc).length;
  /** Whether every place with such trains should be. Spain's missing ones only go where Renfe does. */
  readonly everyPlace = (cc: string) => this.covered.has(cc) && (cc === "ES" || !this.gaps(cc).length);

  spot(id: string): Spot | undefined {
    const [own, station = ""] = id.split(".");
    // A town's id gains its region when another of the same name turns up, and links to it as it was should still work.
    const known = this.towns.has(own!) ? own! : [...this.towns.values()].filter((t) => `${slug(t.name)}-${t.cc.toLowerCase()}` === own).sort((a, b) => this.at(b.stations).length - this.at(a.stations).length)[0]?.id;
    return known && known !== own ? this.exact(station ? `${known}.${station}` : known) : this.exact(id);
  }
  private exact(id: string): Spot | undefined {
    const town = this.towns.get(id);
    if (town) return { id, label: town.name, town, stations: town.stations };
    const station = this.stations.get(id);
    return station && this.through.has(station) ? { id, label: station.label, town: station.town, stations: [station] } : undefined;
  }

  /** The lines that stop at any of these. */
  private at(stations: Station[]): Line[] {
    return stations.length === 1 ? (this.through.get(stations[0]!) ?? []) : [...new Set(stations.flatMap((s) => this.through.get(s) ?? []))];
  }

  /** Each line from here, with every stop here where people can get on. Other towns can lie between two of them. */
  private departing({ stations }: Spot, company = ""): { line: Line; from: number[] }[] {
    const own = new Set(stations);
    return this.at(stations).flatMap((line) => {
      if (company && line.company.id !== company) return [];
      const from = line.stops.flatMap((s, n) => (own.has(s) && n < line.stops.length - 1 && canBoard(line, n) ? [n] : []));
      return from.length ? [{ line, from }] : [];
    });
  }

  /** Which of a town's stops on one line people mean: its busiest station, so Bergen and not Arna on its edge. */
  private main(line: Line, stops: number[]): number {
    return stops.reduce((a, b) => ((this.busy.get(line.stops[b]!) ?? 0) > (this.busy.get(line.stops[a]!) ?? 0) ? b : a));
  }
  /** Where to get on for stop `j`. A train that comes back to a station is caught the last time. */
  private boards(line: Line, own: number[], j: number): number {
    return this.main(line, own.filter((i) => i < j).reverse());
  }
  private ride(line: Line, own: number[], ends: number[]): Ride {
    const j = this.main(line, ends);
    return { line, i: this.boards(line, own, j), j };
  }

  /** Where trains from here go without a change, by town. */
  destinations(from: Spot, company = ""): Destination[] {
    const by = new Map<Town, Ride[]>();
    for (const { line, from: own } of this.departing(from, company)) {
      const ends = new Map<Town, number[]>();
      for (let j = own[0]! + 1; j < line.stops.length; j++) {
        const { town } = line.stops[j]!;
        if (town !== from.town && canLeave(line, j)) ends.set(town, [...(ends.get(town) ?? []), j]);
      }
      for (const [town, js] of ends) {
        const list = by.get(town);
        const ride = this.ride(line, own, js);
        if (list) list.push(ride);
        else by.set(town, [ride]);
      }
    }
    return [...by].map(([town, rides]) => {
      const [firms, ends] = [new Map<Company, number>(), new Map<Station, number>()];
      for (const { line, j } of rides) {
        const n = perWeek(line);
        firms.set(line.company, (firms.get(line.company) ?? 0) + n);
        ends.set(line.stops[j]!, (ends.get(line.stops[j]!) ?? 0) + n);
      }
      const order = <T>(map: Map<T, number>) => [...map].sort((a, b) => b[1] - a[1]).map(([k]) => k);
      return { town, rides, n: weekly(rides), best: fastest(rides), companies: order(firms), night: rides.every(overnight), stations: order(ends) };
    });
  }

  /** How many trains a week stop in a town. */
  readonly traffic = (town: Town) => town.stations.reduce((n, s) => n + (this.busy.get(s) ?? 0), 0);
  /** The ids of every company with a train that stops here. */
  readonly companiesAt = (spot: Spot) => [...new Set(this.at(spot.stations).map((l) => l.company.id))];

  companiesFrom(from: Spot): { company: Company; kinds: string[]; places: number; n: number }[] {
    const by = new Map<Company, { line: Line; i: number }[]>();
    for (const { line, from: own } of this.departing(from)) by.set(line.company, [...(by.get(line.company) ?? []), { line, i: own.at(-1)! }]);
    return [...by].map(([company, list]) => {
      const kinds = new Map<string, number>();
      for (const { line } of list) kinds.set(line.kind, (kinds.get(line.kind) ?? 0) + perWeek(line));
      return { company, kinds: [...kinds].sort((a, b) => b[1] - a[1]).map(([k]) => k), places: this.destinations(from, company.id).length, n: weekly(list.map(({ line, i }) => ({ line, i, j: line.stops.length - 1 }))) };
    }).filter((c) => c.places).sort((a, b) => b.n - a.n);
  }

  /** The trains from one place to another without a change. */
  rides(from: Spot, to: Spot, company = ""): Ride[] {
    const ends = new Set(to.stations);
    return this.departing(from, company).flatMap(({ line, from: own }) => {
      const js = line.stops.flatMap((s, n) => (n > own[0]! && ends.has(s) && canLeave(line, n) ? [n] : []));
      return js.length ? [this.ride(line, own, js)] : [];
    });
  }

  /** Those of one weekday (0 is Monday), as the clock at the first station has it, in order. */
  tripsOn(rides: Ride[], day: number): Trip[] {
    const out: Trip[] = [];
    const seen = new Map<string, Trip>();
    for (const { line, i, j } of rides) for (const run of line.runs) {
      const leaves = run.leaves + line.leaves[i]!;
      const by = Math.floor((leaves + line.stops[i]!.ahead) / DAY);
      if (!(later(run.days, by) & (1 << day))) continue;
      const trip: Trip = { line, i, j, run, leaves: leaves - by * DAY, arrives: run.leaves + line.arrives[j]! - by * DAY, also: [] };
      // Two that leave coupled together are one train to whoever rides it, two companies' as well.
      const key = `${line.stops[i]!.id} ${trip.leaves} ${line.stops[j]!.id} ${trip.arrives}`;
      const one = seen.get(key);
      if (one) {
        if (line.kind !== one.line.kind && !one.also.includes(line.kind)) one.also.push(line.kind);
        continue;
      }
      seen.set(key, trip);
      out.push(trip);
    }
    return out.sort((a, b) => a.leaves - b.leaves || a.arrives - b.arrives);
  }

  /** The best ways there with one change, for trains that leave on one weekday. */
  oneChange(from: Spot, to: Spot, day: number, company = ""): Change[] {
    const ends = new Set(to.stations);
    /** Every train to the end, by the town it could be joined in. */
    const into = new Map<Town, { line: Line; i: number; j: number }[]>();
    for (const line of this.at(to.stations)) {
      if (company && line.company.id !== company) continue;
      const towns = new Set<Town>([from.town, to.town]);
      const js: number[] = [];
      for (let i = line.stops.length - 1; i >= 0; i--) {
        const { town } = line.stops[i]!;
        // Before each of its stations another town can come in between.
        if (ends.has(line.stops[i]!) && canLeave(line, i)) { js.push(i); towns.clear(); towns.add(from.town).add(to.town); }
        if (!js.length || towns.has(town) || !canBoard(line, i)) continue;
        towns.add(town);
        into.set(town, [...(into.get(town) ?? []), { line, i, j: this.main(line, js) }]);
      }
    }
    /** `same` is whether the change is within one station, the better of two that get there at once. */
    const best = new Map<string, Change & { same: boolean }>();
    const boarding = this.departing(from, company).flatMap(({ line, from: own }) => own.map((i) => ({ line, i, j: line.stops.length - 1 })));
    const starts = new Map(this.departing(from, company).map((d) => [d.line, d.from]));
    for (const first of this.tripsOn(boarding, day)) {
      const { line, run } = first;
      const start = first.leaves - line.leaves[first.i]!;
      const key = `${first.leaves} ${line.stops[first.i]!.id}`;
      for (let j = first.i + 1; j < line.stops.length; j++) {
        const stop = line.stops[j]!;
        const next = canLeave(line, j) && into.get(stop.town);
        // The same train can be joined at more than one station here.
        if (!next || this.boards(line, starts.get(line)!, j) !== first.i) continue;
        const there = start + line.arrives[j]!;
        for (const ride of next) {
          const at = ride.line.stops[ride.i]!;
          const least = at === stop ? CHANGE : ACROSS;
          for (const other of ride.line.runs) {
            const off = other.leaves + ride.line.leaves[ride.i]!;
            // The first day it leaves late enough, if it runs then.
            const by = Math.ceil((there + least - off) / DAY);
            const wait = off + by * DAY - there;
            if (wait > LONGEST || !(later(other.days, -by) & (1 << day))) continue;
            const arrives = other.leaves + ride.line.arrives[ride.j]! + by * DAY;
            const now = best.get(key);
            if (now && (now.then.arrives < arrives || (now.then.arrives === arrives && (Number(now.same) - Number(at === stop) || now.wait - wait) >= 0))) continue;
            best.set(key, { first: { line, i: first.i, j, run, leaves: first.leaves, arrives: there, also: [] }, then: { ...ride, run: other, leaves: off + by * DAY, arrives, also: [] }, wait, total: arrives - first.leaves, same: at === stop });
          }
        }
      }
    }
    // One that leaves earlier and gets there no sooner is no use.
    const kept: Change[] = [];
    for (const way of [...best.values()].sort((a, b) => b.first.leaves - a.first.leaves || a.total - b.total)) if (!kept.some((k) => k.then.arrives <= way.then.arrives)) kept.push(way);
    const fastest = Math.min(...kept.map((k) => k.total));
    return kept.filter((k) => k.total <= fastest * 1.5 + 30).reverse();
  }

  /** All of a railway: its towns, those with the most direct trains first. */
  whole(company: string): { towns: { town: Town; places: number }[]; lines: Line[] } {
    const lines = this.lines.filter((l) => l.company.id === company);
    const reach = new Map<Town, Set<Town>>();
    for (const line of lines) {
      line.stops.forEach((stop, i) => {
        const set = reach.get(stop.town) ?? new Set();
        reach.set(stop.town, set);
        if (canBoard(line, i)) for (let j = i + 1; j < line.stops.length; j++) if (canLeave(line, j) && line.stops[j]!.town !== stop.town) set.add(line.stops[j]!.town);
      });
    }
    return {
      lines,
      towns: [...reach].map(([town, to]) => ({ town, places: to.size })).sort((a, b) => b.places - a.places || (a.town.name < b.town.name ? -1 : 1)),
    };
  }
}

/** The least time to change trains, and to get to another station of the same city, in minutes. */
const CHANGE = 15;
const ACROSS = 60;
/** Longer than this between two trains is a stay, not a change. */
const LONGEST = 300;

const perWeek = (line: Line) => line.runs.reduce((n, r) => n + daysIn(r.days), 0);

/** Trains a week, with those that leave coupled together counted once. */
export function weekly(rides: Ride[]): number {
  const seen = new Map<string, number>();
  let n = 0;
  for (const { line, i, j } of rides) for (const run of line.runs) {
    // Two halves can have set out on different days, so both go by the day they leave here.
    const leaves = run.leaves + line.leaves[i]!;
    const by = Math.floor(leaves / DAY);
    const days = later(run.days, by);
    const key = `${line.stops[i]!.id} ${leaves - by * DAY} ${line.stops[j]!.id} ${run.leaves + line.arrives[j]! - by * DAY}`;
    const before = seen.get(key) ?? 0;
    n += daysIn(days & ~before);
    seen.set(key, before | days);
  }
  return n;
}

/** The fastest in minutes, to the station most of them go to. One at the airport can be quicker to reach and no use. */
export function fastest(rides: Ride[]): number {
  const ends = new Map<Station, number>();
  for (const { line, j } of rides) ends.set(line.stops[j]!, (ends.get(line.stops[j]!) ?? 0) + perWeek(line));
  const main = [...ends].sort((a, b) => b[1] - a[1])[0]?.[0];
  return Math.min(...rides.filter((r) => r.line.stops[r.j] === main).map(length));
}

/** Whether every run is on board from 1 to 5 in the morning. */
export const overnight = ({ line, i, j }: Ride) => line.runs.every((run) => {
  const [on, off] = [run.leaves + line.leaves[i]! + line.stops[i]!.ahead, run.leaves + line.arrives[j]! + line.stops[j]!.ahead];
  const one = Math.ceil((on - 60) / DAY) * DAY + 60;
  return off >= one + 240;
});

/** The stretches a set of rides goes along, each once, whichever way. */
export function stretches(rides: Ride[]): [Station, Station][] {
  const out = new Map<string, [Station, Station]>();
  for (const { line, i, j } of rides) for (let n = i; n < j; n++) {
    const [a, b] = [line.stops[n]!, line.stops[n + 1]!];
    out.set(a.id < b.id ? `${a.id} ${b.id}` : `${b.id} ${a.id}`, [a, b]);
  }
  return [...out.values()];
}

export const minutes = length;
export const stopsBetween = ({ i, j }: Ride) => j - i - 1;
export const nearOf = (station: Station, chain: ChainId | "") => (chain ? station.near[CHAINS.findIndex((c) => c.id === chain)]! : station.near.reduce((a, b) => a + b, 0));
/** The most hotels near any one station trains arrive at. Two in one city can share hotels, so they aren't added up. */
export const nearTown = (d: Destination, chain: ChainId | "") => Math.max(...d.stations.map((s) => nearOf(s, chain)));
export const late = (net: Net, feeds: Feed[]) => feeds.filter((f) => aging(f, net.today));
