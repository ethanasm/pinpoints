// The routes a train company runs: "Coast Starlight", or "Paris to Marseille" where its trains have no names. Pure.
import { BRITISH_WHOLE } from "../../../shared/trains.ts";
import { slug } from "../../../shared/text.ts";
import { overnight, type Company, type Line, type Net, type Ride, type Spot, type Station, type Town } from "./net.ts";

export interface Service {
  /** Part of its address, and the only one of its company with it. */
  id: string;
  company: Company;
  name: string;
  /** Whether that is what the railway calls it. The others are named for their ends. */
  named: boolean;
  /** What kind of train it is, such as TGV INOUI, or "" when that says nothing more. */
  kind: string;
  /** Where its longest train starts and ends. */
  ends: [Town, Town];
  /** What to call those two. One with a namesake on the way, such as Vancouver, has its country too. */
  endNames: [string, string];
  /** Whether it only goes one way. */
  oneWay: boolean;
  /** Other places where a good part of its trains start or end, off the way between those two. */
  also: Town[];
  lines: Line[];
  /** Its trains one way, and the other. */
  ways: [Line[], Line[]];
  /** Trains a week in the busier direction. One named for its ends counts only those that go between them. */
  n: number;
  /** The same with every train, and with only those that go from end to end. */
  total: number;
  through: number;
  /** Minutes from end to end, at the fastest. */
  best: number;
  night: boolean;
  stops: Set<Station>;
  /** The track it goes along, without the shortcuts that a map would show for trains that pass a station by. */
  track: [Station, Station][];
  /** The stretches where its other trains stop in between. */
  fast: [Station, Station][];
}

/** Companies whose kinds of train are names of routes, and the ones that are at others. Elsewhere a kind is only a kind: Intercity, ICE. */
const NAMING = new Set(["amtrak", "transwa", "journey-beyond"]);
const NAMES = new Set(["Glacier Express", "Bernina Express", "GoldenPass Express", "Enterprise"]);
/** Names that people know and the timetable leaves out, by where the trains start and end. */
const KNOWN: Record<string, string> = { "via-rail toronto-ca vancouver-ca": "The Canadian", "via-rail halifax-ca montreal-ca": "The Ocean", "via-rail new-york-us toronto-ca": "Maple Leaf" };
const KNOWN_FOR = new Set(Object.keys(KNOWN).map((key) => key.split(" ")[0]!));

export const isNamed = (line: Line) => NAMING.has(line.company.id) || NAMES.has(line.kind);
export const whole = (line: Line): Ride => ({ line, i: 0, j: line.stops.length - 1 });
const WEEK = 7 * 1440;
/** Trains a week. One that splits on the way, or is put together, has a line here for each half and counts once. */
function runs(lines: Line[]): number {
  const seen = new Set<string>();
  let n = 0;
  for (const line of lines) for (const run of line.runs) for (let day = 0; day < 7; day++) if (run.days & (1 << day)) {
    const start = (run.leaves + day * 1440 + WEEK) % WEEK;
    const keys = [`${line.stops[0]!.id} ${start}`, `${line.stops.at(-1)!.id} ${(start + time(line)) % WEEK} end`];
    if (!keys.some((k) => seen.has(k))) n++;
    for (const k of keys) seen.add(k);
  }
  return n;
}
const time = (line: Line) => line.arrives.at(-1)!;
const pair = (line: Line) => [line.stops[0]!.town.id, line.stops.at(-1)!.town.id].sort().join(" ");

/** The routes with names of their own. Quick, since it leaves out the companies that have none. */
export function namedServices(net: Net): Service[] {
  const firms = new Set(net.lines.filter((l) => isNamed(l) || KNOWN_FOR.has(l.company.id)).map((l) => l.company.id));
  return [...firms].flatMap((id) => servicesOf(net, id)).filter((s) => s.named);
}
/** Whether all of its trains are here. Britain's own file leaves out most companies' slow ones, so a count would mislead. */
export const isWhole = (s: Service) => !s.lines.some((l) => l.feeds.some((f) => f.country === "GB") && !BRITISH_WHOLE.has(l.company.name));

/** Whether a train goes the same way as another: by the stops they share, or failing that by the compass. */
function along(line: Line, other: Line): boolean {
  const at = new Map(other.stops.map((s, i) => [s.town, i]));
  const shared = line.stops.flatMap((s) => at.get(s.town) ?? []);
  if (shared.length > 1 && shared[0] !== shared.at(-1)) return shared[0]! < shared.at(-1)!;
  const toward = ({ stops }: Line) => { const [a, b] = [stops[0]!, stops.at(-1)!]; return [b.lat - a.lat, (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180)] as const; };
  const [[x, y], [p, q]] = [toward(line), toward(other)];
  return x * p + y * q >= 0;
}

/** Every stretch between two stops. Those where another of these trains stops in between are apart, as `fast`: a straight line there would only be beside the others, but the railway can be another. */
function trackOf(lines: Line[]): Pick<Service, "track" | "fast"> {
  const where = lines.map((l) => new Map(l.stops.map((s, i) => [s, i])));
  const [track, fast]: [Station, Station][][] = [[], []];
  const seen = new Set<string>();
  for (const { stops } of lines) for (let i = 1; i < stops.length; i++) {
    const [a, b] = [stops[i - 1]!, stops[i]!];
    const key = [a.id, b.id].sort().join(" ");
    if (seen.has(key)) continue;
    seen.add(key);
    (where.some((at) => at.has(a) && at.has(b) && Math.abs(at.get(a)! - at.get(b)!) > 1) ? fast! : track!).push([a, b]);
  }
  return { track: track!, fast: fast! };
}

/** `own` are the trains that give it its name, and `lines` has the shorter ones too. */
function make(net: Net, company: Company, own: Line[], lines: Line[], named: boolean): Service {
  const far = own.reduce((a, b) => (time(b) > time(a) ? b : a));
  // From the busier end: London to Manchester, whichever way takes longer.
  const out = lines.filter((l) => pair(l) === pair(far)).sort((a, b) => net.traffic(b.stops[0]!.town) - net.traffic(a.stops[0]!.town) || time(b) - time(a));
  const longest = out[0]!;
  const ends: [Town, Town] = [longest.stops[0]!.town, longest.stops.at(-1)!.town];
  const ways: [Line[], Line[]] = [lines.filter((l) => along(l, longest)), lines.filter((l) => !along(l, longest))];
  const total = runs(lines);
  const on = new Set(longest.stops.map((s) => s.town));
  const starts = new Map<Town, Line[]>();
  for (const l of lines) for (const t of new Set([l.stops[0]!.town, l.stops.at(-1)!.town])) if (!on.has(t)) starts.set(t, [...(starts.get(t) ?? []), l]);
  const known = KNOWN[`${company.id} ${pair(longest)}`];
  const { kind } = longest;
  const through = Math.max(...ways.map((way) => runs(way.filter((l) => ends.every((t) => l.stops.some((s) => s.town === t))))));
  const every = Math.max(...ways.map(runs));
  const towns = new Set(lines.flatMap((l) => l.stops.map((s) => s.town)));
  const endNames = ends.map((t) => ([...towns].some((o) => o !== t && o.name === t.name) ? `${t.name}, ${t.country}` : t.name)) as [string, string];
  return {
    id: "", company, lines, ways, ends, endNames, oneWay: !ways[1].length, named: named || !!known, name: named ? kind : known ?? (ends[0] === ends[1] ? `${ends[0].name} and back` : endNames.join(" to ")), kind: named || kind === company.name ? "" : kind,
    also: [...starts].map(([t, own]) => ({ t, n: runs(own) })).filter(({ n }) => n >= total / 10).sort((a, b) => b.n - a.n).map(({ t }) => t),
    n: named || known ? every : through, total: every, through, best: Math.min(...lines.filter((l) => pair(l) === pair(longest)).map(time)), night: lines.map(whole).every(overnight),
    stops: new Set(lines.flatMap((l) => l.stops)), ...trackOf(lines),
  };
}

const made = new WeakMap<Net, Map<string, Service[]>>();

/** A company's routes, the busiest first. */
export function servicesOf(net: Net, id: string): Service[] {
  const known = made.get(net) ?? new Map<string, Service[]>();
  made.set(net, known);
  const before = known.get(id);
  if (before) return before;
  const groups = new Map<string, Line[]>();
  for (const line of net.lines) if (line.company.id === id) {
    const key = isNamed(line) ? line.kind : `${line.kind} ${pair(line)}`;
    const own = groups.get(key);
    if (own) own.push(line);
    else groups.set(key, [line]);
  }
  // A train that only goes part of the way of a busier route belongs to that one, if half of that one's own trains go between
  // its ends too. Otherwise one odd train by way of Birmingham would put all of Birmingham's in the route to Manchester.
  const kept: { own: Line[]; lines: Line[]; stops: Set<Station>; n: number }[] = [];
  for (const { lines, n } of [...groups.values()].map((lines) => ({ lines, n: runs(lines) })).sort((a, b) => b.n - a.n)) {
    const stops = new Set(lines.flatMap((l) => l.stops));
    const [a, b] = [lines[0]!.stops[0]!.town, lines[0]!.stops.at(-1)!.town];
    const host = isNamed(lines[0]!) ? undefined : kept.find((k) => k.own[0]!.kind === lines[0]!.kind && k.stops.size >= stops.size && [...stops].every((s) => k.stops.has(s))
      && runs(k.own.filter((l) => l.stops.some((s) => s.town === a) && l.stops.some((s) => s.town === b))) >= k.n / 2);
    if (host) host.lines.push(...lines);
    else kept.push({ own: lines, lines: [...lines], stops, n });
  }
  const { company } = net.lines.find((l) => l.company.id === id) ?? {};
  const all = company ? kept.map(({ own, lines }) => make(net, company, own, lines, isNamed(own[0]!))) : [];
  all.sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1));
  const taken = new Set<string>();
  for (const s of all) {
    // The same address whichever way its longest train goes this week.
    const own = slug(s.named ? s.name : `${s.kind} ${s.ends.map((t) => t.name).sort().join(" ")}`) || "route";
    s.id = own;
    for (let i = 2; taken.has(s.id); i++) s.id = `${own}-${i}`;
    taken.add(s.id);
  }
  known.set(id, all);
  return all;
}

export const serviceOf = (net: Net, line: Line) => servicesOf(net, line.company.id).find((s) => s.lines.includes(line))!;

/** The routes through a place, with how many trains a week stop there in the busier direction. */
export function servicesAt(net: Net, spot: Spot, company = ""): { service: Service; n: number }[] {
  return passing(net.companiesAt(spot).filter((id) => !company || id === company).flatMap((id) => servicesOf(net, id)), spot);
}
/** Those of them with a name of their own. */
export const namedAt = (net: Net, spot: Spot) => passing(namedServices(net), spot);
function passing(services: Service[], spot: Spot): { service: Service; n: number }[] {
  return services.flatMap((service) => {
    if (!spot.stations.some((s) => service.stops.has(s))) return [];
    return [{ service, n: Math.max(...service.ways.map((way) => runs(way.filter((l) => l.stops.some((s) => spot.stations.includes(s)))))) }];
  }).sort((a, b) => b.n - a.n || (a.service.name < b.service.name ? -1 : 1));
}
