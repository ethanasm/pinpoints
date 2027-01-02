// The Flights side: its start screen, and the airport or airline that was searched for, with the route that is open beside it.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { FootNote } from "../about.tsx";
import { aChain, chainName, hotelsOf, ofChain, shortChain } from "../filter.ts";
import { NextIcon, SwapIcon, WarnIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { flightItem } from "../saved.ts";
import { Card, Chip, Chips, leads, Results, Start, useWayBack, type Try } from "../shell/shell.tsx";
import type { MapLook } from "../shell/frame.tsx";
import { hoverPlace, useLines } from "../side/onmap.tsx";
import type { Scene } from "../side/scene.ts";
import { getState, redraw, visitHotels } from "../store.ts";
import { Track } from "../track/button.tsx";
import { took } from "../explore/page.ts";
import { ByTrain, TrainsFoot, useTrainsThere } from "./bytrain.tsx";
import { ChainDrop, Drop, Menu, pickAirline } from "./menu.tsx";
import { nearOf, Net, type Airport, type Leg, type Spot } from "./net.ts";
import { airlinePage, airportPage, airportWords, chipsOf, HOTEL, hotelsAt, hotelsByAirport, legWords, opened, placeWords, routePage, stopWords, type AirlinePage, type AirportPage, type RoutePage } from "./page.ts";
import { destinationsFrom, getFlights, go, goStart, loadFlights, tweak } from "./store.ts";
import { START, writeFlights, type View } from "./view.ts";
import { age, count, gap, holiday, span, weekly } from "./words.ts";
import "./flights.css";

declare const __NEXT__: boolean;
declare const __SAVED__: boolean;
declare const __TRACK__: boolean;

const LINES = { curved: true, closest: 5.5 };
const CREDIT = 'Flights: <a href="https://www.adsb.lol/">adsb.lol</a> (ODbL)';
const look = (label: string): MapLook => ({ ground: "night", credit: CREDIT, label });

// --- The start screen ---

/** The searches it offers, for as many as there are flights for. */
const TRIES: Partial<View>[] = [{ from: "SFO" }, { airline: "UAL" }, { from: "SFO", to: "TYO" }, { from: "LHR" }, { airline: "DLH" }, { from: "SIN" }];
function triesOf(net: Net): Try[] {
  return TRIES.flatMap((view): Try[] => {
    const [from, to, airline] = [net.spot(view.from ?? ""), net.spot(view.to ?? ""), net.airlines.get(view.airline ?? "")];
    const open = () => go({ ...START, ...view });
    if (from && to) return [{ name: `${from.label} to ${to.label}`, go: open }];
    if (from && !view.to) return [{ name: from.label, note: count(net.destinations(from).length, "destination"), go: open }];
    return airline ? [{ name: airline.name, note: count(net.whole(airline.code).routes.length, "route"), go: open }] : [];
  });
}

function FlightStart({ net, lost = "", children }: { net: Net | null; lost?: string; children?: ComponentChildren }) {
  const tries = useMemo(() => (net ? triesOf(net) : []), [net]);
  return (
    <Start title="Where can you fly nonstop?" lead="Search an airline for its route map, an airport for everywhere it goes, or a route for who flies it." over={[-110, 34]} tries={children ? [] : tries}
      look={{ credit: CREDIT, label: "The world, with the flights from San Francisco" }} {...(lost && { lost })}
      credit={<p>{net && `Flights tracked ${span(net.from, net.to)}. `}Contains information from <a href="https://www.adsb.lol/">adsb.lol</a>, made available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</p>}>
      {children}
    </Start>
  );
}

// --- The parts of a list ---

const lights = (id: string) => ({ onMouseEnter: () => hoverPlace(id), onMouseLeave: () => hoverPlace(""), onFocus: (event: { currentTarget: HTMLElement }) => { if (event.currentTarget.matches(":focus-visible")) hoverPlace(id); }, onBlur: () => hoverPlace("") });
const rowOf = (code: string) => document.querySelector<HTMLElement>(`.list [data-place="${CSS.escape(code)}"]`);
/** Marks the row of what the pointer is over on the map. Like the marks on the map, it isn't state. */
function hoverRow(code: string): void {
  for (const row of document.querySelectorAll(".list .row.hot")) row.classList.remove("hot");
  if (code) rowOf(code)?.classList.add("hot");
}

/** `id` is its place on the map, and `share` how long its bar is, of 1. */
function Row({ id, name, tag, sub, right, under, share, on = false, onClick }: { id?: string; name: string; tag?: string; sub?: string; right?: string; under?: string; share?: number; on?: boolean; onClick: () => void }) {
  return (
    <button type="button" class={on ? "row on" : "row"} data-place={id} aria-current={on || undefined} onClick={onClick} {...(id && lights(id))}>
      <span class="two"><b>{name}{tag && <> <i>{tag}</i></>}</b>{sub && <span class="sub">{sub}</span>}</span>
      {(right || under) && <span class="right">{!!share && <span class="often" style={{ width: `${Math.max(3, share * 100)}%` }} />}<b>{right}</b>{under && <span class="sub">{under}</span>}</span>}
    </button>
  );
}
const Head = ({ text, right }: { text: string; right?: string }) => <h2 class="group"><span>{text}</span><span>{right}</span></h2>;
const Note = ({ title, text }: { title: string; text: string }) => <div class="note" role="note"><WarnIcon /><p><b>{title}</b> {text}</p></div>;
/** Says where tracking misses flights. */
function Gap({ airports }: { airports: Airport[] }) {
  const missing = gap(airports);
  return missing && <Note title={missing.title} text={missing.text} />;
}

// --- From an airport ---

type FromPage = AirportPage & { net: Net };
function AirportList({ from, page }: { from: Spot; page: FromPage }) {
  const { view } = getFlights();
  const { chain, airline: code, to } = view;
  const { all, list, airlines, who } = page;
  const airline = page.airline;
  if (!all.length) return (
    <>
      <Gap airports={from.airports} />
      <div class="empty">
        <p>{airline ? `${airline.name} wasn't tracked flying from here regularly.` : "Either no airline flies from here regularly now, or nobody nearby was tracking planes."}</p>
        <div>{airline && <button type="button" class="solid" onClick={() => go({ airline: "" })}>See every airline</button>}<button type="button" class="quiet" onClick={goStart}>Search again</button></div>
      </div>
    </>
  );
  const most = Math.max(1, ...(airlines ? who : list).map((d) => d.n));
  return (
    <>
      {airline
        ? <button type="button" class="text more" onClick={() => go({ from: "", to: "", by: "place" })}>See all of {airline.name}'s routes</button>
        : (
          <div class="pick" role="group" aria-label="List">
            <button type="button" aria-pressed={!airlines} onClick={() => tweak({ by: "place" })}>Destinations</button>
            <button type="button" aria-pressed={airlines} onClick={() => tweak({ by: "airline", to: "" })}>Airlines</button>
          </div>
        )}
      <Gap airports={from.airports} />
      {!airlines && !list.length && <div class="empty"><p role="status">None of these places has {chain && aChain(chain)} within {HOTEL} miles of the airport.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {count(all.length, "destination")}</button></div></div>}
      {airlines
        ? who.map(({ airline, places, n }) => <Row key={airline.code} name={airline.name} sub={count(places, "destination")} right={weekly(n)} share={n / most} onClick={() => pickAirline(page.net, airline.code)} />)
        : page.groups.map(([country, ds]) => (
          <section key={country}><Head text={country} right={ds.length.toLocaleString("en-US")} />{ds.map((d) => (
            <Row key={d.to.code} id={d.to.code} {...placeWords(d, chain, code)} {...(chain ? { under: weekly(d.n) } : { right: weekly(d.n), share: d.n / most })} on={d.to.code === to} onClick={() => go({ to: d.to.code, by: "place" })} />
          ))}</section>
        ))}
    </>
  );
}

/** The airlines from here, each a tap to see where it goes. */
function Airlines({ page }: { page: FromPage }) {
  const { phone } = getState();
  const { few, more } = chipsOf(page.who, page.airline?.code ?? "");
  return (
    <Chips label="Filters">
      {/* A phone has one long row, and the end of it is out of sight. */}
      {phone && <ChainDrop />}
      {few.map(({ airline, places }) => <Chip key={airline.code} name={airline.name} count={places} on={airline === page.airline} onClick={() => pickAirline(page.net, airline === page.airline ? "" : airline.code)} />)}
      {more > 0 && <Drop menu="airline" text={`${more} more`} />}
      {!phone && <ChainDrop />}
    </Chips>
  );
}

// --- An airline's whole map ---

const showFrom = (net: Net, code: string, from: string) => go({ from, airline: net.leaves(code, from) ? code : "" });
function AirlineList({ net, page }: { net: Net; page: AirlinePage }) {
  const { chain } = getFlights().view;
  const most = Math.max(1, ...page.list.map((a) => a.places));
  return (
    <>
      <Head text={chain ? `Most ${hotelsOf(shortChain(chain))} first` : "Most destinations first"} />
      {!page.list.length && <div class="empty"><p role="status">None of them.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {count(page.total, "airport")}</button></div></div>}
      {page.list.map((a) => <Row key={a.airport.code} id={a.airport.code} {...airportWords(a, chain)} {...(!chain && { share: a.places / most })} onClick={() => showFrom(net, page.airline.code, a.airport.code)} />)}
    </>
  );
}

// --- A route, opened ---

/** The hotels where a route ends, and the way to them. */
function Hotels({ to }: { to: Spot }) {
  const { chain } = getFlights().view;
  const near = hotelsAt(to);
  if (!near) return null;
  const { airport } = near;
  const open = (chain: ChainId | "") => visitHotels(near.area, chain);
  const picked = chain && nearOf(airport, chain) ? chain : "";
  return (
    <section class="hotels">
      <h3>Hotels near {to.label}</h3>
      <div>{CHAINS.filter((c) => nearOf(airport, c.id)).map((c) => <button type="button" key={c.id} class={c.id === chain ? "on" : ""} aria-label={`${c.name}, ${count(nearOf(airport, c.id), "hotel")}`} onClick={() => open(c.id)}><Swatch chain={c.id} />{shortChain(c.id)} <span>{nearOf(airport, c.id).toLocaleString("en-US")}</span></button>)}</div>
      <button type="button" class="solid" onClick={() => open(picked)}>See {picked ? hotelsOf(chainName(picked)) : "hotels"} {near.where}</button>
      <p class="fine">Counts are hotels within {HOTEL} miles of the airport.</p>
    </section>
  );
}

/** The same in the new look: each airport with its own hotels, by the programs picked and all of them. */
function AirportHotels({ to, page }: { to: Spot; page: RoutePage }) {
  const { view } = getFlights();
  const picked = view.near ?? (view.chain ? [view.chain] : []);
  const airports = hotelsByAirport(to, page, picked);
  if (!airports.some((a) => a.all)) return null;
  const any = new Intl.ListFormat("en-US", { type: "disjunction" }).format(picked.map(shortChain));
  const open = (area: string, chain: ChainId | "") => () => visitHotels(area, chain, "flights");
  return (
    <section class="ends">
      <h3>Hotels near {to.label}{airports.length > 1 && " airports"}</h3>
      <p class="fine">Within {HOTEL} miles of {airports.length > 1 ? "each airport. Some hotels can be near more than one." : "the airport."}</p>
      <div class="airports">{airports.map((a) => (
        <section key={a.code} aria-label={`Hotels near ${a.name}, ${a.code}`}>
          <h4><span>{a.name} · {a.code}</span>{a.all > 0 && <button type="button" class="text" aria-label={`All ${count(a.all, "hotel")} within ${HOTEL} miles of ${a.code}`} {...leads(`${a.code} all`, open(a.area, ""))}>All {count(a.all, "hotel")}</button>}</h4>
          {picked.length > 0 && a.all > 0 && <p class="sub">{a.match ? `${a.match.toLocaleString("en-US")} match ${any}` : `No ${any} hotels here`}</p>}
          {!a.all && <p class="sub">No hotels within {HOTEL} miles</p>}
          {a.chains.length > 0 && <div>{a.chains.map((c) => <button type="button" key={c.id} aria-label={`${ofChain(c.n, c.id)}, hotels within ${HOTEL} miles of ${a.code}`} {...leads(`${a.code} ${c.id}`, open(a.area, c.id))}><Swatch chain={c.id} />{ofChain(c.n, c.id)}</button>)}</div>}
        </section>
      ))}</div>
    </section>
  );
}

/** How long flights take is Explore's to load. It joins the card when it comes, and the card doesn't wait for it. */
let times: typeof import("../explore/store.ts") | undefined;
function useTimes(): (leg: Leg) => string {
  useEffect(() => { if (__NEXT__ && !times) import("../explore/store.ts").then((m) => { times = m; redraw(); }, console.warn); }, []);
  const extra = times?.getExplore().more.extra;
  return (leg) => { const minutes = extra?.minutes(leg); return minutes !== undefined ? `${took(minutes)} in the air` : extra?.times ? "Flight time unknown" : ""; };
}

/** One airline on a route, with how often it flies as a bar under it. */
function LegRow({ net, leg, most, time }: { net: Net; leg: Leg; most: number; time: string }) {
  const { name, sub } = legWords(net, leg);
  return (
    <button type="button" class="row leg" onClick={() => go({ ...START, airline: leg.airline.code, chain: getFlights().view.chain })}>
      <b>{name}</b><b>{weekly(leg.n)}</b>
      <span class="track" aria-hidden="true"><span class="often" style={{ width: `${(leg.n / most) * 100}%` }} /></span>
      <span class="sub">{time && `${time} · `}{sub}</span><span class="go"><NextIcon /></span>
    </button>
  );
}

/** Shuts the card and puts the focus back on the row it was opened from, or on the title if it has none. */
function shutRoute(): void {
  const { to } = getFlights().view;
  go({ to: "" });
  (rowOf(to) ?? document.querySelector<HTMLElement>(".title h1"))?.focus({ preventScroll: true });
}

function RouteCard({ net, from, to, page, order }: { net: Net; from: Spot; to: Spot; page: RoutePage; order: string[] }) {
  const { view } = getFlights();
  const trains = useTrainsThere(from, to);
  const at = order.indexOf(to.code);
  const step = (by: number) => tweak({ to: order[(at + by + order.length) % order.length]! });
  const title = useWayBack();
  const time = useTimes();
  const most = Math.max(1, ...page.pairs.flatMap((p) => p.legs.map((l) => l.n)));
  return (
    <Card label={`${from.label} to ${to.label}`} list={from.label} what="route" save={__SAVED__ ? flightItem(view, `${from.label} to ${to.label}`, net.airlines.get(view.airline)?.name) : undefined} onClose={shutRoute} {...(at >= 0 && order.length > 1 && { at: `${at + 1} of ${order.length}`, onPrevious: () => step(-1), onNext: () => step(1) })}>
      <h2 tabIndex={-1} ref={title}>{from.label} to {to.label}</h2>
      <p class="who">{page.brief}</p>
      {!page.city && <Gap airports={page.mains} />}
      {page.pairs.map((p) => <section key={p.key}><h3 class="pair"><span>{p.heading}</span><span>{page.pairs.length > 1 && p.right.replace("about ", "")}</span></h3>{p.legs.map((l) => <LegRow key={l.airline.code} net={net} leg={l} most={most} time={time(l)} />)}</section>)}
      {!page.pairs.length && (
        <>
          <div class="empty">
            <p>{page.why}</p>
            {page.others && <div><button type="button" class="solid" onClick={() => go({ airline: "" })}>See airlines that fly nonstop</button></div>}
          </div>
          {!!page.stops.length && <h3 class="pair"><span>One stop, same airline</span><span>{page.stops.length}</span></h3>}
          {page.stops.slice(0, 40).map((s) => <Row key={s.airline.code + s.hub.code} id={s.hub.code} {...stopWords(s)} onClick={() => go({ to: s.hub.code, airline: "" })} />)}
          {page.foot && <p class="fine">{page.foot}</p>}
        </>
      )}
      {__NEXT__ && <AirportHotels to={to} page={page} />}
      <ByTrain trains={trains} />
      <div class="acts"><button type="button" class="quiet" onClick={() => go({ from: view.to, to: view.from })}><SwapIcon />Swap direction</button></div>
      {__TRACK__ && <Track travelers={[page.pairs.map((p) => ({ from: p.legs[0]!.from, to: p.legs[0]!.to, legs: p.legs, n: p.legs.reduce((n, l) => n + l.n, 0) }))]} airline={net.airlines.get(view.airline)} back={writeFlights(view)} />}
      {!__NEXT__ && <Hotels to={to} />}
      <TrainsFoot trains={trains} />
    </Card>
  );
}

// --- The results screen ---

const Foot = ({ net, more = "" }: { net: Net; more?: string }) => (
  <><p>{more && `${more} `}Flights tracked {span(net.from, net.to)}{holiday(net) ? ", a holiday week, so other weeks may differ" : ""}. Counts are approximate.</p><FootNote /></>
);

/** Everything on show for a search. */
interface Shown { from?: Spot; to?: Spot; airport?: FromPage; route?: RoutePage; airline?: AirlinePage; scene: Scene; picked: readonly string[] }

function Found({ net, shown }: { net: Net; shown: Shown }) {
  const { view, menu } = getFlights();
  const { chain, by } = view;
  const { from, to, airport, route, airline } = shown;
  const page = (airport ?? airline)!;
  const tab = (route ?? page).tab;
  useEffect(() => { document.title = `${tab} · Pinpoints`; }, [tab]);
  // Brings the open route's row into view, or the one that was open when a phone shows the list again.
  const before = useRef("");
  useLayoutEffect(() => {
    const row = rowOf(view.to || before.current);
    before.current = view.to;
    const scroller = row?.closest<HTMLElement>(".list");
    if (!row || !scroller?.clientHeight) return;
    const top = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (top < 34 || top + row.offsetHeight > scroller.clientHeight) scroller.scrollTop += top - scroller.clientHeight / 3;
  }, [view.to]);
  const order = useMemo(() => airport?.groups.flatMap(([, list]) => list.map((d) => d.to.code)) ?? [], [airport]);
  const flown = airport?.airline ?? airline?.airline;
  const said = from ? (from.airports.length > 1 ? `${from.label} (all airports)` : `${from.label} (${from.code})`) : flown!.name;
  return (
    <>
      <Results look={look(`Map of ${tab}`)} said={from && to ? `${from.label} to ${to.label}` : said} title={page.brief} save={__SAVED__ ? flightItem({ ...view, to: "" }, from ? from.label : flown!.name, flown?.name) : undefined} onHome={goStart} about={`${view.from} ${view.airline} ${chain} ${by}`}
        sub={from ? (airport!.airlines ? `Nonstop from ${from.label}` : `From ${from.label}${flown ? ` on ${flown.name}` : ", all airlines"}`) : `Everywhere ${flown!.name} flies`}
        action={(page.clear || (from && flown)) && <button type="button" class="text" onClick={() => (page.clear ? tweak({ chain: "" }) : pickAirline(net, ""))}>Show all</button>}
        chips={airport ? airport.who.length > 0 && <Airlines page={airport} /> : <Chips label="Filters"><Drop menu="from" text="From anywhere" /><ChainDrop /></Chips>}
        foot={<Foot net={net} {...(page.foot && { more: page.foot })} />}
        card={from && to && route && <RouteCard net={net} from={from} to={to} page={route} order={order} />}>
        {age(net.to) === "old" && <Note title={`These flights are from ${span(net.from, net.to)}.`} text="The weekly update hasn't come through since." />}
        {airport ? <AirportList from={from!} page={airport} /> : <AirlineList net={net} page={airline!} />}
      </Results>
      {menu && <Menu key={menu} net={net} />}
    </>
  );
}

function find(net: Net, view: View): Shown | null {
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  if (!from) {
    const airline = airlinePage(net, view.airline, view);
    return { airline, scene: airline.scene, picked: [] };
  }
  const airport = { ...airportPage(net, from, view, destinationsFrom(net, from, view.airline)), net };
  if (!to) return { from, airport, scene: airport.scene, picked: [] };
  const route = routePage(net, from, to, view);
  return { from, to, airport, route, ...opened(airport, route, () => airportPage(net, from, { ...view, chain: "" }, airport.all)) };
}

export function Flights() {
  const { net, view } = getFlights();
  const ready = net instanceof Net ? net : null;
  const gone = !!ready && age(ready.to) === "gone";
  const asked = view.from || view.airline;
  const lost = !ready ? "" : view.from && !ready.spot(view.from) ? `We don't know an airport with the code ${view.from}.` : view.to && !ready.spot(view.to) ? `We don't know an airport with the code ${view.to}.`
    : view.airline && !ready.airlines.get(view.airline) ? "That airline wasn't tracked flying any route regularly in the last four weeks." : "";
  const shown = useMemo(() => (ready && asked && !lost && !gone ? find(ready, view) : null), [ready, view]);
  // The globe of the start screen has one airport's flights on it.
  const first = useMemo(() => {
    const sfo = !gone && ready?.spot("SFO");
    return sfo ? { ...airportPage(ready!, sfo, START).scene, key: "start" } : null;
  }, [ready]);
  const onPick = (code: string) => {
    if (!ready) return;
    if (!shown) go({ ...START, from: "SFO", to: code });
    else if (!shown.from) showFrom(ready, view.airline, code);
    else if (shown.route?.stops.some((s) => s.hub.code === code)) go({ to: code, airline: "" });
    else if (!shown.from.airports.some((a) => a.code === code)) go({ to: code, by: "place" });
  };
  useLines({ scene: shown?.scene ?? first, ground: "night", look: LINES, picked: shown?.picked ?? [], move: !!shown, onPick, onHover: hoverRow });
  useEffect(() => { if (!shown) document.title = "Flights · Pinpoints"; }, [!shown]);
  if (shown) return <Found net={ready!} shown={shown} />;
  if (gone) return <FlightStart net={null}><div class="say" role="status"><p><b>Flights are out of date.</b> The last ones we have are from {span(ready!.from, ready!.to)}, too long ago to go by. Hotels are still up to date.</p></div></FlightStart>;
  if (net === "failed") return <FlightStart net={null}><div class="say" role="status"><p>We couldn't load the flights. Check your connection and try again.</p><button type="button" class="quiet" onClick={loadFlights}>Try again</button></div></FlightStart>;
  if (asked && !ready) return <FlightStart net={null}><p class="say" role="status">Loading flights…</p></FlightStart>;
  return <FlightStart net={ready} lost={lost} />;
}
