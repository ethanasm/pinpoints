// The Trains side: its start screen, and the panel for a place, a company or one of its routes. A way between two places opens as a card.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { TRAIN_STILLS } from "../../../shared/featured.ts";
import { aChain, chainName, hotelsOf, shortChain } from "../filter.ts";
import { FootNote } from "../about.tsx";
import { DownIcon, PlaneIcon, SwapIcon, TrainIcon, WarnIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { trainItem, type Item } from "../saved.ts";
import { Card, Results as Screen, Start, type Try } from "../shell/shell.tsx";
import { hoverPlace, useLines } from "../side/onmap.tsx";
import { drawn, Tracks } from "../side/tracks.ts";
import { withStage } from "../stage/view.tsx";
import { getState, HAS_FLIGHTS, switchTo, visit, visitHotels } from "../store.ts";
import { planeWords, type Planes } from "./beside.ts";
import { Filters, Menu, type Firm } from "./menu.tsx";
import { nearOf, Net, stretches, weekly, type Change, type Company, type Destination, type Ride, type Spot, type Station, type Trip } from "./net.ts";
import { changeWords, companyPage, coveredList, footOf, hotelsAt, keyOf, lostPage, markOf, placePage, placeWords, routePage, servicePage, wayOf, serviceWords, stationWords, stopsOf, throughWords, TIMES, townWords, tripLabel, tripWords, viewOfService, type CompanyPage, type Lost, type Page, type PlacePage, type RoutePage, type ServicePage } from "./page.ts";
import { planesBetween } from "./plane.ts";
import { lightWay, RideBar, useRide, type Riding } from "./player.tsx";
import { companyHit, examples, spotHit } from "./search.ts";
import { isWhole, namedAt, servicesOf, type Service } from "./service.ts";
import { dayShown, destinationsFrom, getTrains, go, goStart, loadTracks, loadTrains, lostPlace, setTrains, tweak } from "./store.ts";
import { START, type View } from "./view.ts";
import { count, often, WEEKDAYS, type Remark } from "./words.ts";
import "./trains.css";

declare const __PAID__: boolean;
/** The new look, which has the player at the bottom of a phone (tools/site/next.ts). */
declare const __NEXT__: boolean;
declare const __SAVED__: boolean;

/** A small map has no room for it, nor a small start screen for the list of countries. Both are under About and credits, and the list says whose times it has. */
const small = (card = false) => getState().phone || window.innerWidth < (card ? 1400 : 1100);
const credit = (card = false) => (small(card) ? "" : "Timetables: the railways, under About and credits");

// --- The start screen ---

/** A few to start with: one of each kind of search, then the places and companies with the most to see. */
function triesOf(net: Net): Try[] {
  // Without Italy's own timetables, which the paid site leaves out, Milan is no place to start.
  const more = TRAIN_STILLS.filter((v) => !__PAID__ || v.id !== "train-milan").flatMap((v) => { const [spot, company] = [net.spot(v.from), net.companies.get(v.company)]; return spot ? [spotHit(net, spot, "")] : company ? [companyHit(net, company, "")] : []; });
  const hits = [...new Map([...examples(net), ...more].map((h) => [h.title, h])).values()];
  return hits.slice(0, 7).map((h) => ({ name: h.title, note: h.right, go: () => go(h.go) }));
}

function TrainStart({ lost }: { lost: string }) {
  const { net, tracks } = getTrains();
  const ready = net instanceof Net ? net : null;
  const tries = useMemo(() => (ready ? triesOf(ready) : []), [ready]);
  useEffect(() => { document.title = "Trains · Pinpoints"; }, []);
  // The railways on the globe, once they are here.
  useEffect(() => {
    if (!(tracks instanceof Tracks)) return;
    return withStage((stage) => {
      let gone = false;
      let off = () => {};
      import("./way.ts").then(({ network }) => { if (!gone) off = stage.lay(network(tracks)); }, (error: unknown) => console.warn(error));
      return () => { gone = true; off(); };
    });
  }, [tracks]);
  return (
    <Start title="Where can you go by train?" lead="Search a train such as the Coast Starlight, a company for its routes, a city for everywhere it goes, or two cities for who runs between them." over={[-98, 36]}
      look={{ credit: credit(), label: "The world, with the railways that long-distance trains run on" }} tries={tries} {...(lost && { lost })}
      credit={ready && <p>Long-distance trains in {small() ? `${ready.covered.size} countries` : coveredList(ready)}.</p>}>
      {net === "failed" ? <Failed /> : !ready && <p class="say" role="status">Loading trains…</p>}
    </Start>
  );
}

const Failed = () => <div class="say" role="status"><p>We couldn't load the trains. Check your connection and try again.</p><button type="button" class="quiet" onClick={loadTrains}>Try again</button></div>;

// --- The pieces of a list ---

/** `id` is its place on the map, and `way` the track there. */
function Row({ id, name, sub, right, under, strong, on = false, way, onClick }: { id?: string; name: string; sub?: string; right?: string; under?: string; strong?: boolean; on?: boolean; way?: () => [number, number][][]; onClick: () => void }) {
  const lit = (is: boolean) => { hoverPlace(is && id ? id : ""); lightWay((is && way?.()) || null); };
  return (
    <button type="button" class={on ? "row on" : "row"} data-row={id} aria-current={on || undefined} onClick={onClick} {...(id && { onMouseEnter: () => lit(true), onMouseLeave: () => lit(false), onBlur: () => lit(false), onFocus: (event: { currentTarget: HTMLElement }) => { if (event.currentTarget.matches(":focus-visible")) lit(true); } })}>
      <span class="two"><b>{name}</b>{sub && <span class="sub">{sub}</span>}</span>
      {(right || under) && <span class="right"><span class={strong ? "bold" : "sub"}>{right}</span>{under && <span class="sub">{under}</span>}</span>}
    </button>
  );
}
const Head = ({ text, right = "", color }: { text: string; right?: string; color?: string | undefined }) => <h2 class="group"><span>{color && <i class="dot" style={{ background: color }} />}{text}</span><span>{right}</span></h2>;
const Note = ({ title, text }: Remark) => <div class="note" role="note"><WarnIcon /><p><b>{title}</b> {text}</p></div>;
const Remarks = ({ all }: { all: Remark[] }) => <>{all.map((r) => <Note key={r.title} {...r} />)}</>;
const Fine = ({ page: { feeds } }: { page: Page }) => (feeds.length ? <p class="fine">{footOf(feeds)}</p> : null);
const openService = (s: Service) => go(viewOfService(s, getTrains().view.chain));
const Lists = ({ now, all, pick }: { now: string; all: [key: string, name: string][]; pick(key: string): void }) => (
  <div class="pick" role="group" aria-label="List">{all.map(([key, name]) => <button type="button" key={key} aria-pressed={now === key} onClick={() => pick(key)}>{name}</button>)}</div>
);

/** `runs` is how many trains there are each day, where a day without any can't be picked. */
function DayPicker({ now = dayShown(), runs }: { now?: number; runs?: number[] }) {
  return (
    <div class="pick days" role="group" aria-label="Day">
      {WEEKDAYS.map((name, i) => <button type="button" key={name} aria-label={name} aria-pressed={i === now} disabled={runs && !runs[i]} onClick={() => tweak({ day: i })}>{name.slice(0, getState().phone ? 1 : 3)}</button>)}
    </div>
  );
}

/** Every stop of one train, with the time at each. With a ride, those behind the train are coloured, and a tap on a time takes it there. */
function Stops({ trip, riding }: { trip: Trip; riding?: Riding | undefined }) {
  const { chain } = getTrains().view;
  const list = useRef<HTMLOListElement>(null);
  const stop = riding?.spot.stop ?? -1;
  // The list follows a train that is moving, and leaves alone someone who is reading it.
  useLayoutEffect(() => {
    const [own, scroller] = [list.current?.children[stop] as HTMLElement | undefined, list.current?.closest(".list")];
    if (!own || !scroller || !riding?.t) return;
    const [row, box] = [own.getBoundingClientRect(), scroller.getBoundingClientRect()];
    if (row.top < box.top + 60 || row.bottom > box.bottom - 60) scroller.scrollTop += row.top - box.top - box.height / 2;
  }, [stop]);
  return (
    <ol class={riding ? "stops riding" : "stops"} ref={list}>
      {stopsOf(trip, chain).map((s, n) => (
        <li key={s.key} class={[s.end && "last", n < stop && "past", n === stop && `now${riding!.spot.part ? " gone" : ""}`].filter(Boolean).join(" ")} aria-current={n === stop ? "step" : undefined} onMouseEnter={() => hoverPlace(s.town)} onMouseLeave={() => hoverPlace("")}>
          {/* The bar on the map does the same from the keyboard. */}
          {riding ? <button type="button" class="when" tabIndex={-1} aria-label={`Take the train to ${s.label}`} onClick={() => riding.seek(n ? riding.ride.arrives[n]! : 0)}><time>{s.time}</time><i /></button> : <span class="when"><time>{s.time}</time><i /></span>}
          <span class="two"><button type="button" onClick={() => go({ ...START, from: s.town, chain })}>{s.label}</button>{s.sub && <span class="sub">{s.sub}</span>}</span>
        </li>
      ))}
    </ol>
  );
}

// --- A place ---

/** Named trains shown over the places, before "See all". */
const NAMED = 4;

function PlaceList({ net, from, page, named, tracks }: { net: Net; from: Spot; page: PlacePage; named: ReturnType<typeof namedAt>; tracks: Tracks | undefined }) {
  const { view } = getTrains();
  const { chain, to } = view;
  const company = net.companies.get(view.company);
  const { all, picked, by, through, counted } = page;
  const own = by === "place" && !company && !chain ? named : [];
  const known = through.filter((t) => t.service.named);
  const others = through.filter((t) => !t.service.named);
  const box = useRef<HTMLDivElement>(null);
  // Bring the row of the card into view when it was picked on the map, or came with the address.
  useLayoutEffect(() => {
    const [row, scroller] = [to && box.current?.querySelector<HTMLElement>(".row.on"), box.current?.closest(".list")];
    if (!row || !scroller) return;
    const top = row.offsetTop - scroller.scrollTop;
    if (top < 44 || top + row.offsetHeight > scroller.clientHeight) scroller.scrollTop = row.offsetTop - scroller.clientHeight / 3;
  }, [to]);
  const wayTo = (d: Destination) => () => (tracks ? stretches(d.rides).map(([a, b]) => tracks.path(a, b)) : []);
  const routes = (list: PlacePage["through"], title: string) => !!list.length && <section><Head text={title} right={counted && list.some((t) => isWhole(t.service)) ? "Stopping here, each way" : ""} />{list.map((t) => <Row key={markOf(t.service)} id={markOf(t.service)} {...throughWords(t, counted)} onClick={() => openService(t.service)} />)}</section>;
  return (
    <div ref={box}>
      <Remarks all={page.remarks} />
      {from.id !== from.town.id && <button type="button" class="text more" onClick={() => go({ from: from.town.id, to: "" })}>See every station in {from.town.name}</button>}
      {company && <button type="button" class="text more" onClick={() => go({ from: "", to: "", by: "" })}>See all of {company.name}'s trains</button>}
      {!all.length && <div class="empty"><p>{company ? `${company.name} has no long-distance train from here.` : "Trains end here, but none we have starts here."}</p><div><button type="button" class="solid" onClick={() => (company ? go({ company: "" }) : goStart())}>{company ? "See every company" : "Search again"}</button></div></div>}
      {!!own.length && (
        <section>
          <Head text="Trains with a name" right={own.some((t) => isWhole(t.service)) && counted ? "Each way" : ""} />
          {own.slice(0, NAMED).map((t) => <Row key={markOf(t.service)} id={markOf(t.service)} {...throughWords(t, counted)} onClick={() => openService(t.service)} />)}
          {own.length > NAMED && <button type="button" class="text more" onClick={() => tweak({ to: "", by: "route" })}>See all {own.length}</button>}
        </section>
      )}
      {by === "place" && !!all.length && !picked.length && chain && <div class="empty"><p role="status">None of these places has {aChain(chain)} within a mile of the station.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {count(all.length, "place")}</button></div></div>}
      {by === "place" && page.groups.map(([name, ds]) => (
        <section key={name}><Head text={name} right={ds.length.toLocaleString("en-US")} color={chain ? undefined : TIMES.find((t) => t.name === name)?.color} />{ds.map((d) => <Row key={d.town.id} id={d.town.id} on={net.spot(to)?.town === d.town} {...placeWords(net, from, d, chain)} way={wayTo(d)} onClick={() => go({ to: d.town.id, by: "" })} />)}</section>
      ))}
      {by === "station" && page.own.map((own) => <Row key={own.station.id} {...stationWords(own)} onClick={() => go({ from: own.station.id, by: "" })} />)}
      {by === "route" && <>{routes(known, "Trains with a name")}{routes(others, known.length ? "Other routes" : "Busiest first")}</>}
      <Fine page={page} />
    </div>
  );
}

// --- From one place to another, in a card ---

/** The hotels where a route ends, and the way to them. */
function Hotels({ stations }: { stations: Station[] }) {
  const { chain } = getTrains().view;
  const near = hotelsAt(stations, chain);
  if (!near) return null;
  const { station } = near;
  const open = (chain: ChainId | "") => visitHotels(near.area, chain);
  const picked = chain && nearOf(station, chain) ? chain : "";
  return (
    <section class="by">
      <h3>Hotels within a mile of {station.label}</h3>
      <div>{CHAINS.filter((c) => nearOf(station, c.id)).map((c) => <button type="button" key={c.id} class={c.id === chain ? "on" : ""} aria-label={`${c.name}, ${count(nearOf(station, c.id), "hotel")}`} onClick={() => open(c.id)}><Swatch chain={c.id} />{shortChain(c.id)} {nearOf(station, c.id)}</button>)}</div>
      <button type="button" class="solid" onClick={() => open(picked)}>See {picked ? hotelsOf(chainName(picked)) : "hotels"} near the station</button>
    </section>
  );
}

/** The train beside the plane. The plane's half comes later, or not at all. */
function Compare({ from, to, right, under }: { from: Spot; to: Spot; right: string; under: string }) {
  const [planes, set] = useState<Planes | null>(null);
  const [x, y] = [from.town, to.town];
  useEffect(() => {
    let gone = false;
    set(null);
    planesBetween(x, y).then((p) => { if (!gone) set(p); }, (error: unknown) => console.warn(error));
    return () => { gone = true; };
  }, [x.id, y.id]);
  const plane = planes && planeWords(planes);
  return (
    <div class="ways">
      <div class="way on"><span><TrainIcon />Train</span><b>{right}</b><span class="sub">{under}</span></div>
      {plane && <button type="button" class="way" onClick={() => visit(planes.url)}><span><PlaneIcon />Plane</span><b>{plane.right}</b><span class="sub">{plane.under}</span></button>}
    </div>
  );
}

function TripRow({ trip, open, many }: { trip: Trip; open: boolean; many: boolean }) {
  const { times, later, sub, right, under } = tripWords(trip, many);
  return (
    <div class={open ? "trip open" : "trip"}>
      <button type="button" class="row" aria-expanded={open} onClick={() => setTrains({ open: open ? "" : keyOf(trip) })}>
        <span class="two"><b>{times}{later && <> <i>{later}</i></>}</b><span class="sub">{sub}</span></span>
        <span class="right"><b>{right}</b><span class="sub">{under}</span></span><DownIcon />
      </button>
      {open && <Stops trip={trip} />}
    </div>
  );
}

function Itinerary({ way }: { way: Change }) {
  const { times, later, total, steps } = changeWords(way);
  return (
    <article class="change">
      <h4><span>{times}{later && <> <i>{later}</i></>}</span><span>{total}</span></h4>
      {steps.map(([time, text]) => <p key={text}><span>{time}</span><span>{text}</span></p>)}
    </article>
  );
}

/** Shuts the card and puts the focus back on the row it came from, or on the title if it has none. */
function leaveCard(): void {
  const { net, view } = getTrains();
  const town = net instanceof Net ? net.spot(view.to)?.town.id : "";
  go({ to: "" });
  const row = town && document.querySelector<HTMLElement>(`[data-row="${CSS.escape(town)}"]`);
  (row || document.querySelector<HTMLElement>(".title h1"))?.focus({ preventScroll: true });
}

function RouteCard({ from, to, page, firms }: { from: Spot; to: Spot; page: RoutePage; firms: Firm[] }) {
  const { open, view } = getTrains();
  const { compare, ways, pairs, trips, whole, dayName } = page;
  return (
    <Card label={page.tab} list={from.label} what="route" save={__SAVED__ ? trainItem({ ...view, line: "", back: false }, `${from.label} to ${to.label}`, firms.find((f) => f.id === view.company)?.name, from.town.where || from.town.country) : undefined} onClose={leaveCard} back={<button type="button" class="text swap" aria-label="Swap direction" onClick={() => go({ from: view.to, to: view.from })}><SwapIcon />Swap</button>}>
      <h2 tabIndex={-1}>{from.label} to {to.label}</h2>
      <p class="who">{page.brief}</p>
      {compare && <Compare from={from} to={to} {...compare} />}
      <Filters firms={firms} />
      <Remarks all={page.remarks} />
      {pairs.map((p) => <section key={p.key}><h3 class="split"><span>{p.heading}</span><span>{p.right}</span></h3>{p.rows.map(({ key, service, ...row }) => <Row key={key} {...row} onClick={() => openService(service)} />)}</section>)}
      {page.others && <div class="empty"><p>Other companies go there without a change.</p><div><button type="button" class="solid" onClick={() => go({ company: "" })}>See direct trains</button></div></div>}
      <h3 class="split"><span>{pairs.length ? `${whole ? "Every train" : "Trains"} on a ${dayName}` : `One change, on a ${dayName}`}</span><span>{whole && trips.length ? trips.length : ""}</span></h3>
      <DayPicker />
      {trips.map((t) => <TripRow key={keyOf(t)} trip={t} open={keyOf(t) === open} many={pairs.length > 1} />)}
      {!!pairs.length && !trips.length && <div class="empty"><p role="status">{whole ? "None" : "None that we have"} on a {dayName}. Pick another day.</p></div>}
      {!!pairs.length && !!ways.length && <h3 class="split"><span>One change, on a {dayName}</span></h3>}
      {ways.map((way) => <Itinerary key={keyOf(way.first)} way={way} />)}
      {ways.length ? <p class="tip">You may need two tickets, so leave time in case the first train is late.</p>
        : !pairs.length && <div class="empty"><p role="status">We didn't find a way there with one change on a {dayName} either. It may take two, or a night on the way.</p></div>}
      <Hotels stations={page.ends} />
      <Fine page={page} />
    </Card>
  );
}

// --- A company, and one of its routes ---

function CompanyList({ page, lost }: { page: CompanyPage; lost: boolean }) {
  const { chain } = getTrains().view;
  const { company, services, listed, picked } = page;
  const routes = (list: Service[], title: string) => !!list.length && <section><Head text={title} right={list.some(isWhole) ? "Each way" : ""} />{list.map((s) => <Row key={s.id} id={markOf(s)} {...serviceWords(s)} right={isWhole(s) ? often(s.n) : ""} onClick={() => openService(s)} />)}</section>;
  const [known, others] = [services.filter((s) => s.named), services.filter((s) => !s.named)];
  return (
    <>
      {lost && <Note title="That route isn't in this timetable." text={`It may have changed. These are all of ${company.name}'s.`} />}
      <Remarks all={page.remarks} />
      {listed === "route" && <>{routes(known, others.length ? "Trains with a name" : "Busiest first")}{routes(others, known.length ? "Other routes" : "Busiest first")}</>}
      {listed === "place" && <Head text={chain ? `Most ${hotelsOf(shortChain(chain))} first` : "Best connected"} right={chain ? "" : "Direct to"} />}
      {!picked.length && <div class="empty"><p role="status">None of them.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {page.places}</button></div></div>}
      {listed === "place" && picked.map((t) => <Row key={t.town.id} id={t.town.id} {...townWords(t, chain)} onClick={() => go({ from: t.town.id, by: "" })} />)}
      <Fine page={page} />
    </>
  );
}

function ServiceList({ page, riding }: { page: ServicePage; riding: Riding | undefined }) {
  const { company } = page.service;
  const { trips, trip } = page;
  const at = trip ? trips.indexOf(trip) : -1;
  return (
    <>
      <button type="button" class="text more" onClick={() => go({ ...START, company: company.id })}>See all of {company.name}'s routes</button>
      {trips.length > 1 && (
        <div class="which">
          <button type="button" aria-label="Earlier train" disabled={at < 1} onClick={() => setTrains({ open: keyOf(trips[at - 1]!) })}><DownIcon /></button>
          <select aria-label="Train" value={trip && keyOf(trip)} onChange={(e) => setTrains({ open: e.currentTarget.value })}>{trips.map((t) => <option key={keyOf(t)} value={keyOf(t)}>{tripLabel(t)}</option>)}</select>
          <button type="button" aria-label="Later train" disabled={at > trips.length - 2} onClick={() => setTrains({ open: keyOf(trips[at + 1]!) })}><DownIcon /></button>
        </div>
      )}
      {trip ? <><Head text={`Every stop to ${trip.line.stops[trip.j]!.town.name}`} right={`${count(trip.line.stops.length, "stop")}, ${tripWords(trip, false).right}`} /><Stops trip={trip} riding={riding} /></>
        : <div class="empty"><p role="status">{page.none}</p></div>}
      <Remarks all={page.remarks} />
      {page.tips.map((tip) => <p class="tip" key={tip}>{tip}</p>)}
      <Filters hotels />
      <Fine page={page} />
    </>
  );
}

/** A place we have nothing for. */
const LostList = ({ lost, page }: { lost: Lost; page: ReturnType<typeof lostPage> }) => (
  <>
    <Note {...page.note} />
    <div class="empty"><div>
      {page.hotels && <button type="button" class="solid" onClick={() => visitHotels(lost.id, "")}>See hotels in {lost.name}</button>}
      {HAS_FLIGHTS && <button type="button" class="quiet" onClick={() => switchTo("flights")}>Look at flights</button>}
    </div></div>
    <Head text="Where we have trains" />
    <p class="tip">{page.where}</p>
  </>
);

// --- The results screen ---

const Legend = () => <div class="legend" aria-hidden="true">{TIMES.map((t) => <span key={t.name}><i class="dot" style={{ background: t.color }} />{getState().phone ? t.short : t.name}</span>)}</div>;

/** What an address is for, once the trains are here. */
type Asked = { lost: Lost } | { from: Spot; to: Spot | undefined } | { service: Service } | { company: Company; gone: boolean };

interface Shown {
  lost?: Lost;
  page?: ReturnType<typeof lostPage>;
  service?: ServicePage;
  company?: CompanyPage;
  /** The route asked for isn't one of the company's. */
  gone?: boolean;
  from?: Spot;
  place?: PlacePage;
  /** The companies from there, and the trains with a name. */
  firms?: Firm[];
  named?: ReturnType<typeof namedAt>;
  /** With the card: where to, the way there, and the companies on it. */
  to?: Spot;
  route?: RoutePage;
  runs?: Firm[];
}

/** Everything a page shows that takes work, so that it is only done when the address changes and not on every draw. */
function read(net: Net, asked: Asked, view: View, today: number, open: string): Shown {
  if ("lost" in asked) return { lost: asked.lost, page: lostPage(net, asked.lost) };
  if ("service" in asked) return { service: servicePage(net, asked.service, view, today, open) };
  if ("company" in asked) return { company: companyPage(net, asked.company.id, view), gone: asked.gone };
  const { from, to } = asked;
  const place = placePage(net, from, { ...view, to: "" }, destinationsFrom(net, from, view.company));
  const firms: Firm[] = net.companiesFrom(from).map(({ company, places }) => ({ ...company, n: places }));
  const by = new Map<Company, Ride[]>();
  if (to) for (const r of net.rides(from, to)) by.set(r.line.company, [...(by.get(r.line.company) ?? []), r]);
  return { from, place, firms, named: namedAt(net, from), ...(to && { to, route: routePage(net, from, to, view, today, open), runs: [...by].map(([c, rides]): Firm => ({ ...c, n: weekly(rides) })).sort((a, b) => b.n - a.n) }) };
}

/** What the list is about, to save. A place without trains isn't. */
function saves(net: Net, { lost, from, service, company }: Shown, view: View): Item | undefined {
  if (lost) return undefined;
  const firm = net.companies.get(view.company)?.name;
  return trainItem({ ...view, to: "", line: service ? view.line : "", back: !!service?.both && service.back }, from?.label ?? service?.service.name ?? company!.company.name, service && firm ? wayOf(firm, service) : firm, from && (from.town.where || from.town.country));
}

/** Room for the bar that plays a trip: under the search on a phone, and along the bottom of a wider map. */
const BAR = { phone: __NEXT__ ? { bottom: 82 } : { top: 88 }, wide: { bottom: 124 } };
const LINES = { curved: false, closest: 9 } as const;
const NOTHING: [number, number][][] = [];

function Results({ net, asked }: { net: Net; asked: Asked }) {
  const { phone, theme } = getState();
  const { view, menu, open, tracks } = getTrains();
  const day = dayShown();
  const key = "lost" in asked ? asked.lost.id : "";
  const all = useMemo(() => read(net, asked, view, day, open), [net, view, day, open, key]);
  const { place, route, company, service } = all;
  const page: Page = route ?? place ?? company ?? service ?? all.page!;
  const { scene } = page;
  const known = tracks instanceof Tracks ? tracks : undefined;
  // One way between two places is what the map is about, and only one of those is ever in coral.
  const way = useMemo(() => (route ? drawn(scene, false, tracks).map((d) => d.points) : NOTHING), [route, tracks]);
  useLines({ scene, ground: theme, tracks, look: LINES, onPick: (id) => { const to = page.follow(id); if (to) go(to); } });
  const riding = useRide(service?.trip, way, tracks);
  useEffect(() => { document.title = `${page.tab} · Pinpoints`; }, [page.tab]);
  const { from, to, company: firm, line, back, chain, by } = view;
  const head = place ? { title: place.brief, sub: `${place.by === "place" && !view.company ? "From" : place.by === "place" ? `${net.companies.get(view.company)!.name}, from` : "Through"} ${all.from!.label}` }
    : company ? { title: company.company.name, sub: company.brief }
      : service ? { title: service.service.name, sub: <>{[service.service.company.name, service.service.named ? service.service.endNames.join(" to ") : service.service.kind].filter(Boolean).join(", ")}<br />{service.facts.slice(1).map(([what, value]) => `${value} ${what.toLowerCase()}`).join(", ").replace(/^a/, "A")}</> }
        : { title: phone ? page.brief : page.title, sub: "" };
  const ways = service && (
    <>
      {service.both && <div class="pick" role="group" aria-label="Direction">{[false, true].map((way) => <button type="button" key={String(way)} aria-pressed={service.back === way} onClick={() => tweak({ back: way })}>To {service.service.ends[way ? 0 : 1].name}</button>)}</div>}
      <DayPicker now={service.day} runs={service.runs} />
    </>
  );
  // Where there is little height, they would leave none for the stops.
  const low = window.innerHeight < 700;
  const said = all.lost?.name ?? (route ? `${all.from!.label} to ${all.to!.label}` : all.from?.label ?? service?.service.name ?? company!.company.name);
  return (
    <>
      <Screen look={{ ground: theme, credit: credit(!!route), label: page.tab }} said={said} {...head} save={__SAVED__ ? saves(net, all, view) : undefined} about={`${from} ${firm} ${line} ${back} ${chain} ${by} ${key}`} onHome={goStart}
        action={!route && page.clear ? <button type="button" class="text" onClick={() => tweak({ chain: "" })}>Clear</button> : undefined}
        chips={place ? (
          <>
            {!view.company && <Lists now={place.by} all={[["place", "Places"], ["route", "Routes"], ...(all.from!.stations.length > 1 ? [["station", "Stations"] as [string, string]] : [])]} pick={(by) => (to ? go : tweak)({ to: "", by: by === "place" ? "" : by as View["by"] })} />}
            {place.by === "place" && <Filters firms={all.firms!} hotels />}
          </>
        ) : company ? (
          <>
            {!chain && <Lists now={company.listed} all={[["route", "Routes"], ["place", "Places"]]} pick={(by) => tweak({ by: by === "route" ? "" : "place" })} />}
            <Filters hotels />
          </>
        ) : !low && ways}
        foot={<FootNote />}
        card={route && <RouteCard from={all.from!} to={all.to!} page={route} firms={all.runs!} />}
        over={riding ? <RideBar riding={riding} /> : page.legend && !route ? <Legend /> : undefined} {...(riding && { clear: phone ? BAR.phone : BAR.wide })}>
        {low && ways}
        {place ? <PlaceList net={net} from={all.from!} page={place} named={all.named!} tracks={known} /> : company ? <CompanyList page={company} lost={all.gone!} /> : service ? <ServiceList page={service} riding={riding} /> : <LostList lost={all.lost!} page={all.page!} />}
      </Screen>
      {menu && <Menu key={menu} net={net} firms={all.runs ?? all.firms ?? []} />}
    </>
  );
}

/** While an address waits for the trains, or when they never came. */
function Waiting({ failed }: { failed: boolean }) {
  useEffect(() => { document.title = "Trains · Pinpoints"; }, []);
  return <Screen look={{ ground: getState().theme, credit: "", label: "Map of trains" }} said="" title={failed ? "Something went wrong" : "Loading trains…"} about="" onHome={goStart}>{failed && <Failed />}</Screen>;
}

export function Trains() {
  const { net, view } = getTrains();
  const ready = net instanceof Net ? net : null;
  useEffect(loadTracks, [ready]);
  const asked = view.from || view.company;
  if (!asked) return <TrainStart lost="" />;
  if (!ready) return <Waiting failed={net === "failed"} />;
  const [from, to, company] = [ready.spot(view.from), ready.spot(view.to), ready.companies.get(view.company)];
  const gone = (!from && view.from) || (!to && view.to);
  if (gone) {
    // A place with no trains can be one the hotels know, once their list is here.
    const lost = lostPlace(ready, gone);
    if (lost) return <Results net={ready} asked={{ lost }} />;
    return getState().data === "loading" ? <Waiting failed={false} /> : <TrainStart lost="We don't know a place with trains at that address. Try searching for it." />;
  }
  if (!company && view.company) return <TrainStart lost="We don't have that train company's trains." />;
  if (from) return <Results net={ready} asked={{ from, to }} />;
  const service = view.line ? servicesOf(ready, company!.id).find((s) => s.id === view.line) : undefined;
  return <Results net={ready} asked={service ? { service } : { company: company!, gone: !!view.line }} />;
}
