// The Trains side: its start screen, and one results screen for a place, a route or a train company.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { STILL, TRAIN_STILLS } from "../../../shared/featured.ts";
import { aChain, chainName, shortChain } from "../filter.ts";
import { DownIcon, PlaneIcon, SearchIcon, TrainIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { MapView } from "../side/mapview.tsx";
import { Head, Note, Row } from "../side/rows.tsx";
import type { Look } from "../side/scene.ts";
import { getState, HAS_FLIGHTS, switchTo, visit, visitHotels } from "../store.ts";
import { SideSwitch } from "../switch.tsx";
import { planeWords, type Planes } from "./beside.ts";
import { Finder, FindScreen, HINT, KindIcon } from "./finder.tsx";
import { Drop, Menu } from "./menu.tsx";
import { nearOf, Net, type Change, type Spot, type Station, type Trip } from "./net.ts";
import { changeWords, companyPage, coveredList, footOf, hotelsAt, keyOf, lostPage, markOf, placePage, placeWords, routePage, servicePage, serviceWords, stationWords, stillOf, stopsOf, throughWords, TIMES, townWords, tripLabel, tripWords, viewOfService, type Lost, type Page } from "./page.ts";
import { planesBetween } from "./plane.ts";
import { examples } from "./search.ts";
import { isWhole, servicesOf, type Service } from "./service.ts";
import { dayShown, destinationsFrom, getTrains, go, goStart, loadTrains, lostPlace, openAbout, openFind, setTrains, takesFocus, tweak } from "./store.ts";
import { START } from "./view.ts";
import { count, often, WEEKDAYS, type Remark } from "./words.ts";
import "../side/side.css";
import "./trains.css";

// --- The start screen ---

const LOOK: Look = { credit: { wide: "Timetables: the railways, under About and credits", narrow: "" }, curved: false, closest: 9 };

/** Trains over a still map, as one drawing. */
function Still({ net, view }: { net: Net; view: (typeof TRAIN_STILLS)[number] }) {
  const { path, dots, home } = useMemo(() => stillOf(net, view), [net]);
  return (
    <svg viewBox={`0 0 ${STILL.width} ${STILL.height}`} preserveAspectRatio="xMidYMid slice">
      <path d={path} fill="none" stroke="#0e6470" stroke-width="1" stroke-opacity="0.55" />
      {dots.map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.9" fill="#0e6470" stroke="#fff" stroke-width="0.6" />)}
      {home && <circle cx={home[0]} cy={home[1]} r="4.5" fill="#2a2b36" stroke="#fff" stroke-width="1.5" />}
    </svg>
  );
}

function Tile({ net, view }: { net: Net | null; view: (typeof TRAIN_STILLS)[number] }) {
  const spot = net?.spot(view.from);
  const company = net?.companies.get(view.company);
  if (net && !spot && !company) return null;
  const places = !net ? "" : spot ? count(net.destinations(spot).length, "place") : count(servicesOf(net, view.company).length, "route");
  return (
    <button type="button" class="tile" disabled={!net} onClick={() => go({ ...START, from: view.from, company: view.company })}>
      <span class="shot" aria-hidden="true"><img src={`/places/${view.id}.webp`} alt="" width={STILL.width * 2} height={STILL.height * 2} />{net && <Still net={net} view={view} />}</span>
      <span class="under"><b>{spot?.label ?? company?.name ?? "…"}</b><span>{places}</span></span>
    </button>
  );
}

function Start({ lost }: { lost: string }) {
  const { phone } = getState();
  const { net } = getTrains();
  const ready = net instanceof Net ? net : null;
  useEffect(() => {
    // The map is next, so fetch it while the person is choosing.
    const id = setTimeout(() => void import("../side/map.ts").catch(() => {}), 1500);
    return () => clearTimeout(id);
  }, []);
  return (
    <main class="start fly">
      <div class="lead">
        <div class="top"><p class="brand">Pinpoints</p><SideSwitch /></div>
        <div class="ask">
          <h1>Where can you go by train?</h1>
          <p>Search a train such as the Coast Starlight, a company for its routes, a city for everywhere it goes, or two cities for who runs between them.</p>
          {phone ? <button type="button" class="field where" aria-label="Search for a train, company, city or route" onClick={openFind}><SearchIcon /><span class="soft">{HINT}</span></button> : <Finder />}
          {lost && <p class="lost" role="status">{lost}</p>}
          {net === "failed" && <div class="say" role="status"><p>We couldn't load the trains. Check your connection and try again.</p><button type="button" class="quiet" onClick={loadTrains}>Try again</button></div>}
          {ready && (
            <div class="tries">
              <p class="hint">For example</p>
              {examples(ready).map((hit) => <button type="button" class="place" key={hit.title} onClick={() => go(hit.go)}><KindIcon kind={hit.kind} /><span class="sub kind">{hit.kind[0]!.toUpperCase() + hit.kind.slice(1)}</span><span class="name">{hit.title}</span></button>)}
            </div>
          )}
        </div>
      </div>
      {net !== "failed" && (
        <section class="tiles">
          <h2>A few to start with</h2>
          <div>{TRAIN_STILLS.map((view) => <Tile key={view.id} net={ready} view={view} />)}</div>
        </section>
      )}
      <div class="end">
        <footer class="foot">Not affiliated with, or endorsed by, any railway or hotel company. {ready && `Long-distance trains in ${coveredList(ready)}. `}<button type="button" onClick={openAbout}>About and credits</button></footer>
        <p>Maps <a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></p>
      </div>
    </main>
  );
}

// --- What each search shows ---

/** The day of the ways last worked out, since the page asks again on every draw. */
let changes: { net: Net; key: string; ways: Change[] } | undefined;
function waysFor(net: Net, from: Spot, to: Spot, day: number, company: string): Change[] {
  const key = `${from.id} ${to.id} ${company} ${day}`;
  if (changes?.net !== net || changes.key !== key) changes = { net, key, ways: net.oneChange(from, to, day, company) };
  return changes.ways;
}

interface Shown extends Page {
  body: ComponentChildren;
}

const Remarks = ({ all }: { all: Remark[] }) => <>{all.map((r) => <Note key={r.title} title={r.title} text={r.text} />)}</>;
const openService = (s: Service) => go(viewOfService(s, getTrains().view.chain));

function place(net: Net, from: Spot): Shown {
  const { view } = getTrains();
  const { chain } = view;
  const company = net.companies.get(view.company);
  const page = placePage(net, from, view, destinationsFrom(net, from, view.company));
  const { all, picked, by, through, counted } = page;
  return {
    ...page,
    body: (
      <>
        {!company && (
          <div class="seg by" role="group" aria-label="List">
            <button type="button" aria-pressed={by === "place"} onClick={() => tweak({ by: "" })}>Places</button>
            <button type="button" aria-pressed={by === "route"} onClick={() => tweak({ by: "route" })}>Routes</button>
            {from.stations.length > 1 && <button type="button" aria-pressed={by === "station"} onClick={() => tweak({ by: "station" })}>Stations</button>}
          </div>
        )}
        <Remarks all={page.remarks} />
        {from.id !== from.town.id && <button type="button" class="text more" onClick={() => go({ from: from.town.id })}>See every station in {from.town.name}</button>}
        {company && <button type="button" class="text more" onClick={() => go({ from: "", to: "", by: "" })}>See all of {company.name}'s trains</button>}
        {!all.length && <div class="empty"><p>{company ? `${company.name} has no long-distance train from here.` : "Trains end here, but none we have starts here."}</p><div><button type="button" class="solid" onClick={() => (company ? go({ company: "" }) : goStart())}>{company ? "See every company" : "Search again"}</button></div></div>}
        {by === "place" && !!all.length && !picked.length && chain && <div class="empty"><p role="status">None of these places has {aChain(chain)} within a mile of the station.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {count(all.length, "place")}</button></div></div>}
        {by === "place" && page.groups.map(([name, ds]) => (
          <section key={name}><Head text={name} right={ds.length.toLocaleString("en-US")} />{ds.map((d) => <Row key={d.town.id} id={d.town.id} {...placeWords(net, from, d, chain)} onClick={() => go({ to: d.town.id, by: "" })} />)}</section>
        ))}
        {by === "station" && page.own.map((own) => <Row key={own.station.id} {...stationWords(own)} onClick={() => go({ from: own.station.id, by: "" })} />)}
        {by === "route" && !!through.length && <Head text="Busiest first" right={counted && through.some((t) => isWhole(t.service)) ? "Stopping here, each way" : ""} />}
        {by === "route" && through.map((t) => <Row key={markOf(t.service)} id={markOf(t.service)} {...throughWords(t, counted)} onClick={() => openService(t.service)} />)}
      </>
    ),
  };
}

/** The hotels where a route ends, and the way to them. */
function Hotels({ stations }: { stations: Station[] }) {
  const { chain } = getTrains().view;
  const near = hotelsAt(stations, chain);
  if (!near) return null;
  const { station } = near;
  const open = (chain: ChainId | "") => visitHotels(near.area, chain);
  const picked = chain && nearOf(station, chain) ? chain : "";
  return (
    <section class="hotels">
      <h2>Hotels within a mile of {station.label}</h2>
      <div>{CHAINS.filter((c) => nearOf(station, c.id)).map((c) => <button type="button" key={c.id} class={c.id === chain ? "on" : ""} aria-label={`${c.name}, ${count(nearOf(station, c.id), "hotel")}`} onClick={() => open(c.id)}><Swatch chain={c.id} />{shortChain(c.id)} {nearOf(station, c.id)}</button>)}</div>
      <button type="button" class="solid" onClick={() => open(picked)}>See {picked ? `${chainName(picked)} ` : ""}hotels near the station</button>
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

/** `runs` is how many trains there are each day, where a day without any can't be picked. */
function DayPicker({ now = dayShown(), runs }: { now?: number; runs?: number[] }) {
  return (
    <div class="seg days" role="group" aria-label="Day">
      {WEEKDAYS.map((name, i) => <button type="button" key={name} aria-label={name} aria-pressed={i === now} disabled={runs && !runs[i]} onClick={() => tweak({ day: i })}>{name.slice(0, getState().phone ? 1 : 3)}</button>)}
    </div>
  );
}

/** Every stop of one train, with the time at each. */
function Stops({ trip }: { trip: Trip }) {
  const { chain } = getTrains().view;
  return (
    <ol class="stops">
      {stopsOf(trip, chain).map((s) => <li key={s.key} class={s.end ? "last" : ""}><span>{s.time}</span><i /><span><button type="button" onClick={() => go({ ...START, from: s.town, chain })}>{s.label}</button>{s.sub && <span class="sub">{s.sub}</span>}</span></li>)}
    </ol>
  );
}

function TripRow({ trip, open, many }: { trip: Trip; open: boolean; many: boolean }) {
  const { times, later, sub, right, under } = tripWords(trip, many);
  return (
    <div class={open ? "trip open" : "trip"}>
      <button type="button" class="row split" aria-expanded={open} onClick={() => setTrains({ open: open ? "" : keyOf(trip) })}>
        <span class="two"><span class="name bold">{times}{later && <> <i>{later}</i></>}</span><span class="sub">{sub}</span></span>
        <span class="two right"><span class="bold">{right}</span><span class="sub">{under}</span></span><DownIcon />
      </button>
      {open && <Stops trip={trip} />}
    </div>
  );
}

function Itinerary({ way }: { way: Change }) {
  const { times, later, total, steps } = changeWords(way);
  return (
    <article class="change">
      <h3><span>{times}{later && <> <i>{later}</i></>}</span><span>{total}</span></h3>
      {steps.map(([time, text]) => <p key={text}><span>{time}</span><span>{text}</span></p>)}
    </article>
  );
}

function route(net: Net, from: Spot, to: Spot): Shown {
  const { view, open } = getTrains();
  const page = routePage(net, from, to, view, dayShown(), open, waysFor);
  const { compare, ways, pairs, trips, whole, dayName } = page;
  return {
    ...page,
    body: pairs.length ? (
      <>
        {compare && <Compare from={from} to={to} {...compare} />}
        <Remarks all={page.remarks} />
        {pairs.map((p) => <section key={p.key}><Head text={p.heading} right={p.right} />{p.rows.map(({ key, service, ...row }) => <Row key={key} {...row} onClick={() => openService(service)} />)}</section>)}
        <Head text={`${whole ? "Every train" : "Trains"} on a ${dayName}`} right={whole && trips.length ? String(trips.length) : ""} />
        <DayPicker />
        {trips.map((t) => <TripRow key={keyOf(t)} trip={t} open={keyOf(t) === open} many={pairs.length > 1} />)}
        {!trips.length && <div class="empty"><p role="status">{whole ? "None" : "None that we have"} on a {dayName}. Pick another day.</p></div>}
        <Hotels stations={page.ends} />
      </>
    ) : (
      <>
        {compare && <Compare from={from} to={to} {...compare} />}
        <Remarks all={page.remarks} />
        {page.others && <div class="empty"><p>Other companies go there without a change.</p><div><button type="button" class="solid" onClick={() => go({ company: "" })}>See direct trains</button></div></div>}
        <Head text={`One change, on a ${dayName}`} />
        <DayPicker />
        {ways.map((way) => <Itinerary key={keyOf(way.first)} way={way} />)}
        {ways.length ? <p class="tip">You may need two tickets, so leave time in case the first train is late.</p>
          : <div class="empty"><p role="status">We didn't find a way there with one change on a {dayName} either. It may take two, or a night on the way.</p></div>}
        <Hotels stations={page.ends} />
      </>
    ),
  };
}

function wholeCompany(net: Net, id: string, lost: boolean): Shown {
  const { view } = getTrains();
  const { chain } = view;
  const page = companyPage(net, id, view);
  const { company, services, listed, picked } = page;
  return {
    ...page,
    body: (
      <>
        {lost && <Note title="That route isn't in this timetable." text={`It may have changed. These are all of ${company.name}'s.`} />}
        {!chain && (
          <div class="seg by" role="group" aria-label="List">
            <button type="button" aria-pressed={listed === "route"} onClick={() => tweak({ by: "" })}>Routes</button>
            <button type="button" aria-pressed={listed === "place"} onClick={() => tweak({ by: "place" })}>Places</button>
          </div>
        )}
        <Remarks all={page.remarks} />
        {listed === "route" && <><Head text="Busiest first" right={services.some(isWhole) ? "Each way" : ""} />{services.map((s) => <Row key={s.id} id={markOf(s)} {...serviceWords(s)} right={isWhole(s) ? often(s.n) : ""} onClick={() => openService(s)} />)}</>}
        {listed === "place" && <Head text={chain ? `Most ${shortChain(chain)} hotels first` : "Best connected"} right={chain ? "" : "Direct to"} />}
        {!picked.length && <div class="empty"><p role="status">None of them.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {page.places}</button></div></div>}
        {listed === "place" && picked.map((t) => <Row key={t.town.id} id={t.town.id} {...townWords(t, chain)} onClick={() => go({ from: t.town.id, by: "" })} />)}
      </>
    ),
  };
}

/** One route: its line, and every stop of one of its trains. */
function oneService(net: Net, service: Service): Shown {
  const { view, open } = getTrains();
  const page = servicePage(net, service, view, dayShown(), open);
  const { company, ends } = service;
  const { back, trips, trip } = page;
  const at = trip ? trips.indexOf(trip) : -1;
  return {
    ...page,
    body: (
      <>
        <button type="button" class="text more" onClick={() => go({ ...START, company: company.id })}>See all of {company.name}'s routes</button>
        <dl class="facts">{page.facts.map(([what, value]) => <div key={what}><dt>{what}</dt><dd>{value}</dd></div>)}</dl>
        {page.tips.map((tip) => <p class="tip" key={tip}>{tip}</p>)}
        <Remarks all={page.remarks} />
        {page.both && (
          <div class="seg by toward" role="group" aria-label="Direction">
            <button type="button" aria-pressed={!back} onClick={() => tweak({ back: false })}>To {ends[1].name}</button>
            <button type="button" aria-pressed={back} onClick={() => tweak({ back: true })}>To {ends[0].name}</button>
          </div>
        )}
        <DayPicker now={page.day} runs={page.runs} />
        {trips.length > 1 && (
          <div class="pick">
            <button type="button" aria-label="Earlier train" disabled={at < 1} onClick={() => setTrains({ open: keyOf(trips[at - 1]!) })}><DownIcon /></button>
            <select aria-label="Train" value={trip && keyOf(trip)} onChange={(e) => setTrains({ open: e.currentTarget.value })}>{trips.map((t) => <option key={keyOf(t)} value={keyOf(t)}>{tripLabel(t)}</option>)}</select>
            <button type="button" aria-label="Later train" disabled={at > trips.length - 2} onClick={() => setTrains({ open: keyOf(trips[at + 1]!) })}><DownIcon /></button>
          </div>
        )}
        {trip ? <><Head text={`Every stop to ${trip.line.stops[trip.j]!.town.name}`} right={count(trip.line.stops.length, "stop")} /><Stops trip={trip} /></>
          : <div class="empty"><p role="status">{page.none}</p></div>}
      </>
    ),
  };
}

/** A place we have nothing for. */
function nothing(net: Net, lost: Lost): Shown {
  const page = lostPage(net, lost);
  return {
    ...page,
    body: (
      <>
        <Note {...page.note} />
        <div class="empty"><div>
          {page.hotels && <button type="button" class="solid" onClick={() => visitHotels(lost.id, "")}>See hotels in {lost.name}</button>}
          {HAS_FLIGHTS && <button type="button" class="quiet" onClick={() => switchTo("flights")}>Look at flights</button>}
        </div></div>
        <Head text="Where we have trains" />
        <p class="tip">{page.where}</p>
      </>
    ),
  };
}

// --- The results screen ---

const Legend = () => <div class="legend" aria-hidden="true">{TIMES.map((t) => <span key={t.name}><i style={{ background: t.color }} />{getState().phone ? t.short : t.name}</span>)}</div>;

function Results({ net, page, said }: { net: Net; page: Shown; said: string }) {
  const { phone } = getState();
  const { view, menu, tall, mapProblem, open, tracks } = getTrains();
  const { from, to, company, line, back, day: on, chain, by } = view;
  const [a, b, runs] = [net.spot(from), net.spot(to), net.companies.get(company)];
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (takesFocus() && (document.activeElement === document.body || document.activeElement === null)) title.current?.focus();
  }, [from, to, company, line]);
  useLayoutEffect(() => { list.current?.scrollTo(0, 0); list.current?.parentElement?.scrollTo(0, 0); }, [from, to, company, line, chain, by]);
  useEffect(() => { document.title = `${page.tab} · Pinpoints`; }, [page.tab]);
  // The map is told only when what it shows changes, not on every draw of the page.
  const scene = useMemo(() => page.scene, [net, from, to, company, line, back, on, chain, page.scene.key, page.scene.lines, open]);
  return (
    <main class={`results fly${tall ? " tall" : ""}`}>
      <header>
        <button type="button" class="brand" aria-label="Pinpoints, start again" onClick={goStart}>Pinpoints</button>
        <SideSwitch />
        {phone
          ? <button type="button" class="field where" aria-label={`Search: ${said}. ${a && !b ? "Add a destination" : "Change"}`} onClick={openFind}><SearchIcon /><span>{said}</span><b>{a && !b ? "Add destination" : "Change"}</b></button>
          : <Finder />}
        {line && runs && said !== runs.name ? <Drop menu="line" text={said} on /> : a || !runs ? <Drop menu="company" text={runs?.name ?? "All companies"} on={!!runs} /> : <Drop menu="from" text="From anywhere" on={false} />}
        <Drop menu="chain" text={chain ? chainName(chain) : "Any hotel chain"} on={!!chain} />
      </header>
      <div class="side"><div class="pane">
        <div class="total">
          <h1 ref={title} tabIndex={-1} aria-live="polite">{phone ? page.brief : page.title}</h1>
          {page.clear && <button type="button" class="text" onClick={() => tweak({ chain: "" })}>Clear</button>}
          {phone && <button type="button" class="text" aria-expanded={tall} onClick={() => setTrains({ tall: !tall })}>{tall ? "Show map" : "Full list"}</button>}
        </div>
        <div class="scroll" ref={list}>{page.body}<Foot page={page} /></div>
      </div></div>
      <MapView scene={scene} tracks={tracks} look={LOOK} name={page.tab} problem={mapProblem} onProblem={(mapProblem) => setTrains({ mapProblem })} onPick={(id) => { const to = page.follow(id); if (to) go(to); }}>{page.legend && <Legend />}</MapView>
      {menu && <Menu key={menu} net={net} />}
    </main>
  );
}

const Foot = ({ page: { feeds } }: { page: Page }) => <footer class="foot">{feeds.length > 0 && `${footOf(feeds)} `}<button type="button" onClick={openAbout}>About and credits</button></footer>;

export function Trains() {
  const { phone } = getState();
  const { net, view, finding } = getTrains();
  const ready = net instanceof Net ? net : null;
  const [from, to, company] = [ready?.spot(view.from), ready?.spot(view.to), ready?.companies.get(view.company)];
  const asked = view.from || view.company;
  // A place with no trains can be one the hotels know, once their list is here.
  const { data } = getState();
  const gone = ready && ((view.from && !from && view.from) || (view.to && !to && view.to));
  const lost = gone ? lostPlace(ready, gone) : undefined;
  const waiting = net === "loading" || (gone && !lost && data === "loading");
  const unknown = !ready || waiting ? "" : gone && !lost ? "We don't know a place with trains at that address. Try searching for it." : view.company && !company ? "We don't have that train company's trains." : "";
  const service = ready && company && !from && view.line ? servicesOf(ready, company.id).find((s) => s.id === view.line) : undefined;
  const page = ready && asked && !unknown && !waiting ? (lost ? nothing(ready, lost) : from && to ? route(ready, from, to) : from ? place(ready, from) : service ? oneService(ready, service) : wholeCompany(ready, company!.id, !!view.line)) : null;
  const said = lost?.name ?? (from && to ? `${from.label} to ${to.label}` : from?.label ?? service?.name ?? company?.name ?? "");
  useEffect(() => { if (!page) document.title = "Trains · Pinpoints"; }, [!page]);
  return (
    <>
      {page ? <Results net={ready!} page={page} said={said} /> : asked && waiting ? <Waiting /> : <Start lost={unknown} />}
      {phone && finding && <FindScreen />}
    </>
  );
}

const Waiting = () => <main class="start wait"><div class="lead"><div class="top"><p class="brand">Pinpoints</p><SideSwitch /></div><p class="say" role="status">Loading trains…</p></div></main>;
