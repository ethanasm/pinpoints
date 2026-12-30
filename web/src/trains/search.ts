// Finds train companies, cities, stations and routes from what's typed in the one search box. Pure.
import { searchKey } from "../../../shared/text.ts";
import type { Place } from "../data.ts";
import type { Offer } from "../side/offer.ts";
import { weekly, type Company, type Net, type Spot } from "./net.ts";
import { lostOf } from "./page.ts";
import { namedServices, servicesOf, type Service } from "./service.ts";
import { START, writeTrains, type View } from "./view.ts";
import { count, often } from "./words.ts";

export interface Hit extends Offer {
  kind: "city" | "station" | "train" | "company" | "route" | "missing";
  go: View;
}

interface Entry {
  spot?: Spot;
  company?: Company;
  service?: Service;
  names: string[];
  /** Every word it can be found by, each after a space. */
  words: string;
  weight: number;
}
export type TrainIndex = Entry[];

const NONE = "No direct train";
/** When trains are known to be missing, none here isn't none. */
const UNSURE = "None that we have";
const direct = (hit: Hit) => hit.right !== NONE && hit.right !== UNSURE;
/** What people call a railway, where that isn't its name here. */
const ALSO: Record<string, string[]> = { "deutsche-bahn": ["DB"], sncb: ["NMBS", "Belgian Rail"], sbb: ["CFF", "FFS", "Swiss Rail"], "ceske-drahy": ["CD", "Czech Railways"], obb: ["OEBB", "Austrian Railways"], korail: ["KTX", "SRT"], "irish-rail": ["Iarnrod Eireann"], eurostar: ["Thalys"], ns: ["Dutch Railways"], "pkp-intercity": ["Polish Railways", "PKP"], "via-rail": ["VIA", "Via Rail Canada"], dsb: ["Danish Railways"], vr: ["Finnish Railways"], "journey-beyond": ["The Overland"], renfe: ["AVE", "Avlo"], sncf: ["TGV", "Ouigo", "Inoui"], trenitalia: ["Frecciarossa"] };
const TOWN_ALSO: Record<string, string[]> = { "new-york-us": ["NYC", "NY"], "washington-district-of-columbia-us": ["DC", "Washington DC"], "los-angeles-us": ["LA"] };

export function buildTrainIndex(net: Net): TrainIndex {
  const out: TrainIndex = [];
  const add = (what: { spot?: Spot; company?: Company; service?: Service }, names: string[], where: string, weight: number) => {
    const keys = [...new Set(names.map(searchKey).filter(Boolean))];
    out.push({ ...what, names: keys, words: ` ${[...keys, searchKey(where)].join(" ")}`, weight });
  };
  /** How many trains a week stop at each station, near enough for ranking. */
  const calls = new Map<string, number>();
  const run = new Map<Company, number>();
  for (const line of net.lines) {
    run.set(line.company, (run.get(line.company) ?? 0) + line.runs.length);
    for (const s of line.stops) calls.set(s.id, (calls.get(s.id) ?? 0) + line.runs.length);
  }
  for (const town of net.towns.values()) {
    const own = town.stations.map((s) => calls.get(s.id) ?? 0);
    const all = own.reduce((a, b) => a + b, 0);
    const single = town.stations.length === 1 ? town.stations[0]!.label : "";
    add({ spot: net.spot(town.id)! }, [town.name, ...town.alias, town.nearest, single, ...(TOWN_ALSO[town.id] ?? [])], `${town.where} ${town.country}`, Math.log10(all + 1) + 0.4);
    if (town.stations.length > 1) for (const s of town.stations) {
      const spot = net.spot(s.id);
      if (spot) add({ spot }, [s.label, s.name, ...town.alias.map((a) => `${a} ${s.name}`)], town.country, Math.log10((calls.get(s.id) ?? 0) + 1));
    }
  }
  for (const [company, n] of run) add({ company }, [company.name, ...(ALSO[company.id] ?? [])], "", Math.log10(n + 1) + 0.6);
  // Only those with a name of their own. The others are found as a route between two cities.
  for (const service of namedServices(net)) add({ service }, [service.name, `${service.company.name} ${service.name}`], "", Math.log10(service.n + 1) + 0.9);
  return out;
}

/** How well an entry answers: 0 is not at all, 5 is its whole name. */
function fit(entry: Entry, q: string): number {
  if (!q || !q.split(" ").every((word) => entry.words.includes(` ${word}`))) return 0;
  if (entry.names[0] === q) return 5;
  // A station is rarely meant by its own name alone, such as "Central".
  const other = entry.spot && entry.spot.id !== entry.spot.town.id ? 2 : 4;
  if (entry.names.includes(q)) return other;
  if (entry.names[0]!.startsWith(q)) return 4;
  return entry.names.some((n) => n.startsWith(q)) ? Math.min(3, other) : entry.names.some((n) => ` ${n}`.includes(` ${q}`)) ? 2 : 1;
}
const rank = (index: TrainIndex, q: string, only?: "spot" | "company"): { entry: Entry; tier: number }[] => index
  .flatMap((entry) => { const tier = only && !entry[only] ? 0 : fit(entry, q); return tier ? [{ entry, tier }] : []; })
  .sort((a, b) => b.tier * 1.5 + b.entry.weight - (a.tier * 1.5 + a.entry.weight) || (a.entry.words < b.entry.words ? -1 : 1));

/** Whether both are in one town, so there is no route between them. */
export const sameTown = (a: Spot, b: Spot) => a.town === b.town;

export function spotHit(net: Net, spot: Spot, chain: View["chain"]): Hit {
  const { town } = spot;
  const station = spot.id !== town.id;
  const n = net.destinations(spot).length;
  const where = [town.where, town.country].filter(Boolean).join(", ");
  return { kind: station ? "station" : "city", title: spot.label, sub: station ? `Station, ${town.country}` : town.nearest ? `Nearest long-distance station to ${town.nearest}` : where, right: net.everyPlace(town.cc) && !net.noBrightline(spot) ? count(n, "place") : "Some trains", go: { ...START, chain, from: spot.id } };
}
export function companyHit(net: Net, company: Company, chain: View["chain"], from?: Spot): Hit {
  if (from) return { kind: "company", title: `${company.name} from ${from.label}`, sub: "Train company from one place", right: count(net.destinations(from, company.id).length, "place"), go: { ...START, chain, company: company.id, from: from.id } };
  return { kind: "company", title: company.name, sub: "Train company", right: net.partly(company) ? "Some routes" : count(servicesOf(net, company.id).length, "route"), go: { ...START, chain, company: company.id } };
}
export function routeHit(net: Net, from: Spot, to: Spot, chain: View["chain"]): Hit {
  const n = weekly(net.rides(from, to));
  const whole = net.allDirect(from, to);
  return { kind: "route", title: `${from.label} to ${to.label}`, sub: "Route", right: !n ? (whole ? NONE : UNSURE) : whole ? often(n) : "Direct", go: { ...START, chain, from: from.id, to: to.id } };
}

export const serviceHit = (s: Service, chain: View["chain"]): Hit => ({ kind: "train", title: s.name, sub: `${s.company.name}, ${s.endNames.join(" to ")}`, right: often(s.n), go: { ...START, chain, company: s.company.id, line: s.id } });

/** The busiest routes from a place, for when only its name is typed. */
export const busiest = (net: Net, from: Spot, chain: View["chain"], limit: number): Hit[] => net.destinations(from).sort((a, b) => b.n * Math.min(b.best, 120) - a.n * Math.min(a.best, 120)).slice(0, limit).map((d) => routeHit(net, from, net.spot(d.town.id)!, chain));

function unique(hits: Hit[]): Hit[] {
  const seen = new Set<string>();
  return hits.filter((h) => { const key = `${h.title} ${h.sub}`; return !seen.has(key) && !!seen.add(key); });
}

/** Routes between the best matches for two names, those with a direct train first. */
function routes(net: Net, index: TrainIndex, left: string, right: string, chain: View["chain"]): Hit[] {
  const pick = (q: string, n: number) => rank(index, q, "spot").slice(0, n).map((r) => r.entry.spot!);
  const hits = pick(left, 2).flatMap((from) => (right ? pick(right, 6) : []).flatMap((to) => (sameTown(from, to) ? [] : [routeHit(net, from, to, chain)])));
  return hits.sort((a, b) => Number(direct(b)) - Number(direct(a)));
}

const NAMED = /^\s*(?:from\s+)?(.+?)\s*(?:\s+to(?:\s+|$)|[–—→>/])\s*(.*)$/i;
/** "Lyon from Paris", put the way the rest is read. */
const turned = (text: string) => { const [, to, from] = /^\s*(?:to\s+)?(.+?)\s+from\s+(.+)$/i.exec(text) ?? []; return from ? `${from} to ${to}` : text; };
/** Words that say nothing here. */
const useful = (text: string) => text.replace(/(?:^|\s)(?:direct|trains?|railway)(?=\s|$)/gi, "").trim() || text;

/** The ways the text could be two places. A bare hyphen is part of many names, so every one is tried. */
function halves(index: TrainIndex, text: string): [string, string][] {
  const [, left, right] = NAMED.exec(text) ?? [];
  if (left !== undefined) return [[left, right!]];
  if (index.some((e) => fit(e, searchKey(text)) > 2)) return [];
  return [...text.matchAll(/-/g)].map(({ index: at }) => [text.slice(0, at), text.slice(at + 1)]);
}

/** What to offer. `now` is what's already picked: after a place, the text is most likely where to go from there. */
export function searchTrains(net: Net, index: TrainIndex, typed: string, now: View, limit = 8): Hit[] {
  const { chain } = now;
  const onward = now.from && !now.to ? net.spot(now.from) : undefined;
  // Longer than any name, and the patterns are slow on a long paste.
  const text = turned(useful(typed.slice(0, 100)));
  for (const [left, right] of halves(index, text)) {
    const found = searchKey(left) ? routes(net, index, searchKey(left), searchKey(right), chain) : [];
    if (found.length) return unique(found).slice(0, limit);
  }
  const q = searchKey(text.replace(/^\s*(?:to|from)\s+(?=\S)/i, ""));
  if (!q) return [];
  const best = rank(index, q);
  const hits: Hit[] = [];
  if (onward) for (const { entry, tier } of best.slice(0, 5)) {
    const route = entry.spot && !sameTown(onward, entry.spot) ? routeHit(net, onward, entry.spot, chain) : undefined;
    // Somewhere without a direct train is only worth offering when that is clearly what was typed.
    if (route && (route.right !== NONE || tier > 4 || entry === best[0]!.entry)) hits.push(route);
    if (entry.company && net.destinations(onward, entry.company.id).length) hits.push(companyHit(net, entry.company, chain, onward));
  }
  // "paris lyon", "amtrak chicago": two names with nothing between, when they aren't one name.
  const words = q.split(" ");
  if (words.length > 1 && (best[0]?.tier ?? 0) < 3) for (let i = 1; i < words.length; i++) {
    const start = rank(index, words.slice(0, i).join(" "))[0];
    if (!start || start.tier < 4) continue;
    for (const { entry } of rank(index, words.slice(i).join(" ")).filter((r) => r.tier >= 3).slice(0, 3)) {
      const [spot, company] = [start.entry.spot ?? entry.spot, start.entry.company ?? entry.company];
      if (company && spot && net.destinations(spot, company.id).length) hits.push(companyHit(net, company, chain, spot));
      else if (start.entry.spot && entry.spot && !sameTown(start.entry.spot, entry.spot)) hits.push(routeHit(net, start.entry.spot, entry.spot, chain));
    }
  }
  for (const { entry } of best.slice(0, limit)) hits.push(entry.spot ? spotHit(net, entry.spot, chain) : entry.service ? serviceHit(entry.service, chain) : companyHit(net, entry.company!, chain));
  // A city alone: show that routes can be searched too.
  const top = best[0];
  if (!onward && top?.entry.spot && top.tier >= 3) hits.splice(Math.min(hits.length, 5), 0, ...busiest(net, top.entry.spot, chain, 2));
  return unique(hits).slice(0, limit);
}

/** Cities and countries without trains here, so that a search for one gets an answer. `places` are ones the hotels know. */
function missing(net: Net, places: Place[], query: string, found: Hit[]): Hit[] {
  if (found.some((h) => h.kind !== "route" && h.title.toLowerCase() === query.trim().toLowerCase())) return [];
  const named = new Set([...net.towns.values()].map((t) => `${t.name} ${t.country}`));
  return places.flatMap((p): Hit[] => {
    const lost = lostOf(net, p)!;
    if (named.has(`${lost.name} ${lost.country}`) || (p.kind === "country" && net.covered.has(lost.cc))) return [];
    return [{ kind: "missing", title: p.name, sub: p.where || "Country", right: lost.whole ? "No long-distance trains" : net.stale.has(lost.cc) ? "Out of date" : "No train data yet", go: { ...START, from: p.id } }];
  }).slice(0, found.length > 3 ? 1 : 3);
}

/** What the search box offers: matches for what's typed, or somewhere to go from what's picked. `placesNamed` finds cities and countries that the hotels know. */
export function offersFor(net: Net, index: TrainIndex, query: string, view: View, placesNamed: (query: string) => Place[]): Hit[] {
  if (query.trim()) {
    const found = searchTrains(net, index, query, view);
    return [...found.slice(0, 7), ...missing(net, placesNamed(query.replace(/^.*\bto\s+/i, "")), query, found)];
  }
  const from = net.spot(view.from);
  if (from) return busiest(net, from, view.chain, 6);
  return examples(net).filter((hit) => hit.go.company !== view.company || !view.company);
}

/** One of each, to show what can be searched. */
export function examples(net: Net): Hit[] {
  const [amtrak, paris, lyon] = [net.companies.get("amtrak"), net.spot("paris-fr"), net.spot("lyon-fr")];
  const known = servicesOf(net, "amtrak");
  const train = known.find((s) => s.id === "coast-starlight") ?? known.find((s) => s.id === "california-zephyr");
  return [...(train ? [serviceHit(train, "")] : []), ...(amtrak ? [companyHit(net, amtrak, "")] : []), ...(paris ? [spotHit(net, paris, "")] : []), ...(paris && lyon ? [routeHit(net, paris, lyon, "")] : [])];
}
