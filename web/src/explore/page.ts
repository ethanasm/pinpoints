// What Explore shows for a search, and in which words, but not how. Pure, for the site and the iPhone app.
import { ringId, NEAR_AIRPORT } from "../../../shared/geo.ts";
import type { Typical } from "../../../shared/climate.ts";
import { byWeather, DRY, fahrenheit, WARM, type Climate } from "../../../shared/climate.ts";
import { freeOf, needsPro, shownOf, type Asked as Paid, type ProPart } from "../../../shared/pro.ts";
import { CHAINS } from "../../../shared/chains.ts";
import { shortChain } from "../filter.ts";
import { explore, type Asked, type Extra, type Place, type Way } from "../flights/explore.ts";
import { nearOf, overlap, type Airport, type Leg, type Net, type Spot } from "../flights/net.ts";
import { count, rounded } from "../flights/words.ts";
import { miles } from "../text.ts";
import type { Dot, Place as Mark, Scene } from "../side/scene.ts";
import { ALLIANCES, START, type View } from "./view.ts";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The times offered, in minutes. */
export const TIMES = [120, 180, 240, 360, 480, 600, 840];
export type Unit = "F" | "C";

/** "6h 05m". */
export const took = (minutes: number) => (minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}m` : ""}`);
export const degrees = (celsius: number, unit: Unit) => (unit === "F" ? `${fahrenheit(celsius)}°F` : `${Math.round(celsius)}°C`);
/** To the hundredth, so that what is a little over the limit of `dryWords` doesn't read the same as it. */
const inches = (mm: number) => `${(mm / 25.4).toFixed(2)} in`;
export const warmWords = (unit: Unit) => (unit === "F" ? `Warm ${WARM.from}–${WARM.to}°F` : `Warm ${Math.round((WARM.from - 32) / 1.8)}–${Math.round((WARM.to - 32) / 1.8)}°C`);
export const dryWords = (unit: Unit) => (unit === "F" ? `Dry, up to ${inches(DRY.rain)} of rain and snow` : `Dry, up to ${DRY.rain} mm of rain and snow`);
/** "Marriott or Hyatt": any of them will do. */
export const anyOf = (view: Pick<View, "chains">) => new Intl.ListFormat("en-US", { type: "disjunction" }).format(view.chains.map(shortChain));
/** "San Francisco · SFO", and "New York area · JFK, LGA, EWR" for a city with several. */
export const spotWords = ({ label, airports }: Spot) => (airports.length > 1 ? `${label.replace(/ Area$/, "")} area · ${airports.map((a) => a.code).join(", ")}` : `${label} · ${airports[0]!.code}`);
/** "SFO", or "New York" for a city with several airports. */
const short = ({ label, airports }: Spot) => (airports.length > 1 ? label : airports[0]!.code);

/** Where someone leaves from. A second place that shares an airport with the first is no second place. */
export function spotsOf(net: Net, { from }: Pick<View, "from">): Spot[] {
  const [first, second] = from.flatMap((code) => net.spot(code) ?? []);
  return !first ? [] : second && !overlap(first, second) ? [first, second] : [first];
}

export interface Know { net: Net; extra: Extra; climate: Climate; /** The flight times are still on their way. */ timing?: boolean }

/** One thing asked, as a way to take it off again when nothing fits. */
export interface Loosen { text: string; view: View; n: number }

export interface ExplorePage {
  from: Spot[];
  /** Every match, in order, and the ones to show. */
  all: Place[];
  shown: readonly Place[];
  /** More that Pro would show. None when all of them are on show. */
  more: number;
  /** Whether it is a look at what needs Pro, by someone without it. */
  preview: boolean;
  /** What it is that needs Pro. */
  parts: ProPart[];
  /** What going back to what is free keeps and takes off, and how many places it then has. Only in a preview. */
  free: { keeps: string; removes: string; n: number } | null;
  title: string;
  sub: string;
  /** The filters in a line, without where from: "6h or less · Marriott or Hyatt". */
  asked: string;
  /** How many filters are on. */
  on: number;
  tab: string;
  /** Places that may fit: no flight time is known, or no weather. Never counted as fitting. */
  untimed: number;
  unknown: number;
  /** Asked for, and not done because this copy of the data can't tell. */
  ignored: ("alliance" | "most" | "weather")[];
  filtered: boolean;
  loosen: Loosen[];
  scene: Scene;
}

interface Found { all: Place[]; untimed: number; unknown: number; ignored: ExplorePage["ignored"]; asked: Paid }

/** The airport whose hotels and weather stand for the place: the one with the most of the hotels asked for, or else the busiest. */
export function mainOf({ airports, ways }: Place): Airport {
  if (airports[0]!.hotels || airports.length < 2) return airports[0]!.airport;
  const flown = (airport: Airport) => ways.flat().reduce((n, way) => n + (way.to === airport ? way.n : 0), 0);
  return [...airports].sort((a, b) => flown(b.airport) - flown(a.airport))[0]!.airport;
}
const typicalOf = ({ climate }: Know, place: Place, month: number): Typical => climate.at(mainOf(place).code, month);

function find(know: Know, from: Spot[], view: View): Found {
  const { chains, airline, alliance, most, month } = view;
  const asked: Asked = { from, chains, ...(airline && { airline }), ...(alliance && { alliance }), ...(most && { most }) };
  const found = explore(know.net, know.extra, asked);
  const weather = !!month && (view.warm || view.dry);
  const tells = weather && know.climate.there;
  const sorted = (places: Place[]) => byWeather(places, (place) => typicalOf(know, place, month), tells ? { warm: view.warm, dry: view.dry } : {});
  const { fits, unknown } = sorted(found.places);
  const may = sorted(found.untimed);
  const ignored: Found["ignored"] = [...found.ignored, ...(weather && !tells ? (["weather"] as const) : [])];
  // What did nothing needs no Pro.
  return {
    all: fits, untimed: may.fits.length + may.unknown.length, unknown: unknown.length, ignored,
    asked: { from, chains, ...(alliance && !ignored.includes("alliance") && { alliance }), ...(most && !ignored.includes("most") && { most }), ...(tells && { warm: view.warm, dry: view.dry }) },
  };
}

/** The same search with only what is free. The month stays, which filters nothing by itself. */
export function freeView(view: View): View {
  const { from, chains } = freeOf({ from: view.from.map((code) => ({ code })), chains: view.chains });
  return { ...view, from: from.map((f) => f.code), chains, alliance: "", most: 0, warm: false, dry: false, to: "" };
}
/** Without any filter. Whoever leaves from where stays. */
export const plainView = ({ from }: View): View => ({ ...START, from });
/** What each program would give by itself, with everything else that is asked. */
export const withProgram = (know: Know, view: View, chain: View["chains"][number]) => find(know, spotsOf(know.net, view), { ...view, chains: [chain] }).all.length;
/** The places to leave from that are known and apart, for the address to say what is on show. One that isn't known stays when it is all there is. */
export function settled(net: Net, view: View): View {
  const from = spotsOf(net, view).map((spot) => spot.code);
  return !from.length || from.join() === view.from.join() ? view : { ...view, from };
}

/** Each thing asked, taken off alone, with how many places that gives. Those that help come first. */
function loosenings(know: Know, from: Spot[], view: View): Loosen[] {
  const ways: [string, Partial<View>, boolean][] = [
    [`${took(view.most)} limit`, { most: 0 }, !!view.most], [[view.warm && "warm", view.dry && "dry"].filter(Boolean).join(" and "), { warm: false, dry: false }, view.warm || view.dry],
    [ALLIANCES.find(([id]) => id === view.alliance)?.[1] ?? "", { alliance: "" }, !!view.alliance], [know.net.airlines.get(view.airline)?.name ?? view.airline, { airline: "" }, !!view.airline],
    [anyOf(view), { chains: [] }, view.chains.length > 0], ...(from.length > 1 ? [...from].reverse() : []).map((spot): [string, Partial<View>, boolean] => [spot.label, { from: from.filter((f) => f !== spot).map((f) => f.code) }, true]),
  ];
  return ways.filter(([, , on]) => on).map(([text, patch]) => { const less = { ...view, ...patch, to: "" }; return { text: `Remove ${text}`, view: less, n: find(know, spotsOf(know.net, less), less).all.length }; }).sort((a, b) => b.n - a.n);
}

const both = new Intl.ListFormat("en-US");
/** "SFO and Marriott", and "Hyatt and the 6h limit". */
function freeWords(know: Know, from: Spot[], view: View): { keeps: string; removes: string } {
  const free = freeView(view);
  const filter = [view.warm && "warm", view.dry && "dry"].filter(Boolean).join(" and ");
  return {
    keeps: both.format([short(from[0]!), ...free.chains.map(shortChain), ...(view.airline ? [know.net.airlines.get(view.airline)?.name ?? view.airline] : []), ...(view.month && know.climate.there ? [`${MONTHS[view.month - 1]} weather`] : [])]),
    removes: both.format([...from.slice(1).map(short), ...view.chains.filter((c) => !free.chains.includes(c)).map(shortChain), ...(view.alliance ? [ALLIANCES.find(([id]) => id === view.alliance)?.[1] ?? view.alliance] : []), ...(view.most ? [`the ${took(view.most)} limit`] : []), ...(filter ? [`the ${filter} filter`] : [])]),
  };
}

const markOf = ({ code, label, city, lat, lon }: Airport): Mark => ({ id: code, label, city, lat, lon });
const flights = (place: Place) => Math.min(...place.ways.map((ways) => ways.reduce((n, way) => n + way.n, 0)));

/** The places on the map, each at one airport of its own. In a preview the rest of what is free is behind them. */
function sceneOf(net: Net, from: Spot[], shown: readonly Place[], behind: Place[]): Scene {
  const homes = from.flatMap((spot) => spot.airports);
  const shownAt = new Set(shown.map((p) => p.code));
  const all = [...shown, ...behind.filter((p) => !shownAt.has(p.code))];
  const top = Math.max(1, ...all.map(flights));
  const dots = new Map<Airport, Dot>();
  for (const place of all) for (const way of place.ways.flat()) if (!dots.has(way.to)) dots.set(way.to, { place: markOf(way.to), weight: Math.sqrt(flights(place) / top) });
  for (const home of homes) dots.set(home, { place: markOf(home), weight: 1, main: true });
  return { key: `explore ${from.map((f) => f.code).join()} ${all.map((p) => p.code).sort().join()}`, routes: all.flatMap((p) => p.ways.flat().map((way): [Mark, Mark] => [markOf(way.from), markOf(way.to)])), dots: [...dots.values()] };
}

/** What was asked besides where from, in words: "6h or less", "Marriott or Hyatt". */
function said(know: Know, from: Spot[], view: View, ignored: Found["ignored"]): string[] {
  const limit = view.most && !ignored.includes("most") ? took(view.most) : "";
  const both = from.length > 1;
  const parts = [
    limit && (both ? `${limit} or less for each` : `${limit} or less`), view.chains.length && anyOf(view),
    know.net.airlines.get(view.airline)?.name, !ignored.includes("alliance") && ALLIANCES.find(([id]) => id === view.alliance)?.[1],
    !ignored.includes("weather") && view.month && (view.warm || view.dry) && `${[view.warm && "warm", view.dry && "dry"].filter(Boolean).join(" and ")} in ${MONTHS[view.month - 1]}`,
  ];
  return parts.filter((part): part is string => !!part);
}

function titleOf(n: number, shown: number, preview: boolean, filtered: boolean): string {
  if (!filtered) return count(n, "nonstop destination");
  if (!n) return "0 destinations match these filters";
  if (!preview) return n === 1 ? "1 destination fits" : `${n.toLocaleString("en-US")} destinations fit`;
  if (n > shown) return `Showing ${shown} of ${n.toLocaleString("en-US")} matches`;
  return n === 1 ? "1 destination matches (showing 1 of 1)" : `${n} destinations match (showing all ${n})`;
}

/** Null when no place to leave from is known. */
export function explorePage(know: Know, view: View, pro: boolean): ExplorePage | null {
  const from = spotsOf(know.net, view);
  if (!from.length) return null;
  const { all, untimed, unknown, ignored, asked } = find(know, from, view);
  const parts = needsPro(asked);
  const preview = !pro && parts.length > 0;
  const { shown, more } = shownOf(all, asked, pro);
  const filtered = from.length > 1 || !!(view.chains.length || view.airline || asked.alliance || asked.most || asked.warm || asked.dry);
  const free = freeView(view);
  const behind = preview || !all.length ? find(know, spotsOf(know.net, free), free).all : [];
  const asks = said(know, from, view, ignored);
  // A month by itself filters nothing, but it is something that was picked.
  const month = view.month && know.climate.there && !(view.warm || view.dry) ? [`Weather in ${MONTHS[view.month - 1]}`] : [];
  const start = from.length > 1 ? `Reached nonstop from both ${short(from[0]!)} and ${short(from[1]!)}` : `Nonstop from ${short(from[0]!)}`;
  return {
    from, all, shown, more, preview, parts, free: preview ? { ...freeWords(know, from, view), n: behind.length } : null, untimed, unknown, ignored, filtered,
    title: titleOf(all.length, shown.length, preview, filtered), sub: [start, ...asks].join(" · "), asked: [...asks, ...month].join(" · "), on: asks.length + month.length,
    tab: `From ${from.map((f) => f.label).join(" and ")}`,
    loosen: all.length ? [] : loosenings(know, from, view),
    scene: sceneOf(know.net, from, shown, behind),
  };
}

/** What is never counted as fitting. */
export const mayFit = ({ all, untimed, unknown }: ExplorePage) => {
  const more = (n: number) => (all.length ? `${n.toLocaleString("en-US")} more` : count(n, "place"));
  return [untimed && `${more(untimed)} ${untimed === 1 ? "has an unknown flight time" : "have unknown flight times"}.`, unknown && `${more(unknown)} ${unknown === 1 ? "has" : "have"} unknown weather.`].filter(Boolean).join(" ");
};
const IGNORED = { alliance: "airline alliance", most: "flight time", weather: "weather" };
/** What was asked but not done, when something was: "Not filtered by flight time or weather." */
export const missed = ({ ignored }: Pick<ExplorePage, "ignored">) => `Not filtered by ${new Intl.ListFormat("en-US", { type: "disjunction" }).format(ignored.map((i) => IGNORED[i]))}.`;

// --- The rows and the card ---

/** The shortest time anyone's flights there take, or nothing when none is known. */
export function timeOf(extra: Extra, ways: Way[]): number | undefined {
  const known = ways.flatMap((w) => w.legs.flatMap((leg) => extra.minutes(leg) ?? []));
  return known.length ? Math.min(...known) : undefined;
}

/** "27 Hyatt", and "1 × 1 Hotels" where the name has a number of its own. */
export const ofChain = (n: number, chain: View["chains"][number]) => `${n.toLocaleString("en-US")} ${/^\d/.test(shortChain(chain)) ? "× " : ""}${shortChain(chain)}`;

/** "159 Marriott, 27 Hyatt", of the programs picked. */
export const hotelsNear = (airport: Airport, { chains }: Pick<View, "chains">) =>
  chains.length ? chains.filter((c) => nearOf(airport, c)).map((c) => ofChain(nearOf(airport, c), c)).join(", ") : count(nearOf(airport, ""), "hotel");

/** "Avg 70°F", and "Weather unknown" when no station near it has any. Nothing when no month is picked, or this copy has no weather. */
export function weatherOf(know: Know, place: Place, { month }: Pick<View, "month">, unit: Unit): string {
  if (!month || !know.climate.there) return "";
  const { high } = typicalOf(know, place, month);
  return high === null ? "Weather unknown" : `Avg ${degrees(high, unit)}`;
}

/** "≈150/wk", and nothing when too few were tracked to say. */
export const often = (n: number) => (n ? `≈${rounded(n).toLocaleString("en-US")}/wk` : "");

/** `brief` has the hotels of all the programs as one number. They are near one airport, so none is counted twice. */
export function rowWords(know: Know, place: Place, from: Spot[], view: View, unit: Unit, brief = false) {
  const main = mainOf(place);
  const times = place.ways.map((ways, i) => { const t = timeOf(know.extra, ways); return t === undefined ? "" : from.length > 1 ? `${short(from[i]!)} ${took(t)}` : took(t); });
  const near = brief && view.chains.length > 1 ? count(view.chains.reduce((n, c) => n + nearOf(main, c), 0), "hotel") : hotelsNear(main, view);
  return {
    name: place.label, tag: place.airports.map((a) => a.airport.code).join(", "),
    sub: [times.filter(Boolean).join(", "), near && place.airports.length > 1 ? `${near} near ${main.code}` : near, weatherOf(know, place, view, unit)].filter(Boolean).join(" · "),
    right: often(flights(place)),
  };
}

/** One airport of the place: who flies there, and the hotels near it. */
export interface AirportWords {
  code: string;
  /** "O'Hare" under Chicago, and the whole name where that says more. The only airport has the place's own name already. */
  name: string;
  /** By where they leave from. `from` is empty when there is only one such airport. */
  ways: { key: string; from: string; legs: { leg: Leg; name: string; time: string; often: string }[] }[];
  /** Its hotels' place on the Hotels side. */
  area: string;
  chains: { id: (typeof CHAINS)[number]["id"]; name: string; n: number }[];
}
export interface CardWords {
  /** "Nonstop from San Francisco · 6h or less". */
  sub: string;
  /** Where each lands, when there is no airport that both can fly to. */
  apart: string;
  /** The busiest first. Hotels are by airport, since one near two of them would be counted twice. */
  airports: AirportWords[];
  weather: { title: string; high: string; rain: string } | null;
  /** For two people: where they can land, and the fastest way there for each, in the order of `heads`. */
  meet: { heads: string[]; rows: { code: string; times: string[] }[]; fine: string } | null;
  /** The ways to land at two different airports, when they could also land at one. */
  split: { ways: { legs: string[]; apart: string }[]; text: string } | null;
}

/** The fastest of someone's flights to an airport. Without any, whether there are none at all or only none that fits. */
function fastest(know: Know, from: Spot, ways: Way[], to: Airport, view: View): string {
  const own = ways.filter((way) => way.to === to);
  const minutes = timeOf(know.extra, own);
  if (minutes !== undefined) return took(minutes);
  if (own.length) return know.timing ? "Loading…" : "Unknown";
  const flown = know.net.legs(from).filter((leg) => leg.to === to);
  if (!flown.length) return "No nonstop";
  const mayFit = (leg: Leg) => (!view.airline || leg.airline.code === view.airline) && (!view.alliance || !know.extra.alliances || know.extra.isIn(leg.airline.code, view.alliance)) && know.extra.minutes(leg) === undefined;
  return view.most && know.extra.times && flown.some(mayFit) ? "Unknown" : "None fits";
}

function meetOf(know: Know, place: Place, from: Spot[], view: View, airports: Airport[]): Pick<CardWords, "meet" | "split"> {
  if (from.length < 2) return { meet: null, split: null };
  const heads = from.map((spot) => `From ${short(spot)}`);
  const rows = airports.map((to) => ({ code: to.code, times: from.map((spot, i) => fastest(know, spot, place.ways[i]!, to, view)) }));
  const fits = view.most || view.airline || view.alliance ? "Fastest flight that fits" : "Fastest flight";
  const lands = place.ways.map((ways) => airports.filter((to) => ways.some((way) => way.to === to)));
  const same = lands[0]!.filter((to) => lands[1]!.includes(to));
  const pairs = lands[0]!.flatMap((a) => lands[1]!.filter((b) => b !== a).map((b) => [a, b] as const));
  const leg = (i: number, to: Airport) => { const time = timeOf(know.extra, place.ways[i]!.filter((way) => way.to === to)); return `${short(from[i]!)} → ${to.code}${time === undefined ? "" : ` ${took(time)}`}`; };
  return {
    meet: { heads, rows, fine: `${fits} from each. Time in the air.` },
    split: same.length && pairs.length ? {
      ways: pairs.map(([a, b]) => ({ legs: [leg(0, a), leg(1, b)], apart: `${miles(a, b).replace(/ mi$/, " miles").replace(/^1 miles/, "1 mile")} apart` })),
      text: `Distances are in a straight line. Plan the way between the airports before you go, or both fly to ${new Intl.ListFormat("en-US", { type: "disjunction" }).format(same.map((a) => a.code))}.`,
    } : null,
  };
}

/** One place, opened. */
export function cardOf(know: Know, place: Place, from: Spot[], view: View, unit: Unit): CardWords {
  const typical = typicalOf(know, place, view.month);
  const [first, second] = place.ways.map((ways) => [...new Set(ways.map((way) => way.to.code))]);
  const abroad = [...new Set(place.airports.map((a) => a.airport.country))].filter((c) => !from.some((f) => f.airports.some((a) => a.country === c)));
  const limit = view.most && know.extra.times ? `${took(view.most)} or less${from.length > 1 ? " for each" : ""}` : "";
  const leaves = from.length > 1 || from[0]!.airports.length > 1;
  const airports = place.airports.map(({ airport }) => {
    const ways = place.ways.flat().filter((way) => way.to === airport);
    return {
      n: ways.reduce((n, way) => n + way.n, 0),
      code: airport.code, name: place.airports.length < 2 ? "Nonstop flights" : airport.label.startsWith(`${place.label} `) ? airport.label.slice(place.label.length + 1) : airport.label,
      ways: ways.map((way) => ({
        key: way.from.code, from: leaves ? `From ${way.from.label}, ${way.from.code}` : "",
        legs: way.legs.map((leg) => { const t = know.extra.minutes(leg); return { leg, name: leg.airline.name, time: t === undefined ? (know.timing ? "Loading flight time…" : "Flight time unknown") : took(t), often: often(leg.n) }; }),
      })),
      area: ringId({ ...airport, reach: NEAR_AIRPORT }),
      chains: CHAINS.filter((c) => nearOf(airport, c.id) && (!view.chains.length || view.chains.includes(c.id))).map((c) => ({ id: c.id, name: c.name, n: nearOf(airport, c.id) })),
    };
  }).sort((a, b) => b.n - a.n).map(({ n: _, ...words }) => words);
  const sorted = airports.map((a) => place.airports.find(({ airport }) => airport.code === a.code)!.airport);
  return {
    sub: [abroad.join(" and "), `Nonstop from ${from.map((f) => f.label).join(" and ")}`, limit].filter(Boolean).join(" · "),
    apart: first && second && !first.some((code) => second.includes(code)) ? `You would land at different airports: ${first.join(" or ")} from ${from[0]!.label}, and ${second.join(" or ")} from ${from[1]!.label}.` : "",
    airports, ...meetOf(know, place, from, view, sorted),
    weather: view.month && know.climate.there ? {
      title: `Typical ${MONTHS[view.month - 1]} weather`, high: typical.high === null ? "Unknown" : degrees(typical.high, unit),
      rain: typical.rain === null ? "Unknown" : unit === "F" ? inches(Math.round(typical.rain)) : `${Math.round(typical.rain)} mm`,
    } : null,
  };
}
