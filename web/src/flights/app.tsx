// The Flights side: its start screen, and one results screen for an airport, a route or an airline.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { FLIGHT_STILLS, STILL } from "../../../shared/featured.ts";
import { aChain, chainName, shortChain } from "../filter.ts";
import { SearchIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { getState, visitHotels } from "../store.ts";
import { SideSwitch } from "../switch.tsx";
import { MapView } from "../side/mapview.tsx";
import { Head, Note, Row } from "../side/rows.tsx";
import type { Look } from "../side/scene.ts";
import { Finder, FindScreen, HINT, KindIcon } from "./finder.tsx";
import { chainText, Drop, Menu } from "./menu.tsx";
import { nearOf, Net, type Airport, type Spot } from "./net.ts";
import { airlinePage, airportPage, airportWords, HOTEL, hotelsAt, legWords, placeWords, routePage, stillOf, stopWords, type Page } from "./page.ts";
import { examples } from "./search.ts";
import { destinationsFrom, getFlights, go, goStart, loadFlights, openAbout, openFind, setFlights, takesFocus, tweak } from "./store.ts";
import { START } from "./view.ts";
import { age, aWeek, count, gap, holiday, span } from "./words.ts";
import "../side/side.css";

// --- The start screen ---

/** Routes over a still map, as one drawing. */
function Still({ net, view }: { net: Net; view: (typeof FLIGHT_STILLS)[number] }) {
  const { path, dots, home } = useMemo(() => stillOf(net, view), [net]);
  return (
    <svg viewBox={`0 0 ${STILL.width} ${STILL.height}`} preserveAspectRatio="xMidYMid slice">
      <path d={path} fill="none" stroke="#0e6470" stroke-width={view.airline ? 0.6 : 0.9} stroke-opacity={view.airline ? 0.35 : 0.5} />
      {dots.map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r={view.airline ? 1.6 : 2.2} fill="#0e6470" stroke="#fff" stroke-width="0.7" />)}
      {home && <circle cx={home[0]} cy={home[1]} r="4.5" fill="#2a2b36" stroke="#fff" stroke-width="1.5" />}
    </svg>
  );
}

function Tile({ net, view }: { net: Net | null; view: (typeof FLIGHT_STILLS)[number] }) {
  const spot = net?.spot(view.from);
  const airline = net?.airlines.get(view.airline);
  if (net && !spot && !airline) return null;
  const right = !net ? "" : spot ? count(net.destinations(spot).length, "destination") : count(net.whole(view.airline).routes.length, "route");
  return (
    <button type="button" class="tile" disabled={!net} onClick={() => go({ ...START, from: view.from, airline: view.airline })}>
      <span class="shot" aria-hidden="true"><img src={`/places/${view.id}.webp`} alt="" width={STILL.width * 2} height={STILL.height * 2} />{net && <Still net={net} view={view} />}</span>
      <span class="under"><b>{spot?.label ?? airline?.name ?? "…"}</b><span>{right}</span></span>
    </button>
  );
}

function Start({ lost, children }: { lost: string; children?: ComponentChildren }) {
  const { phone } = getState();
  const { net } = getFlights();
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
          <h1>Where can you fly nonstop?</h1>
          <p>Search an airline for its route map, an airport for everywhere it goes, or a route for who flies it.</p>
          {children ?? (
            <>
              {phone ? <button type="button" class="field where" aria-label="Search for an airline, airport or route" onClick={openFind}><SearchIcon /><span class="soft">{HINT}</span></button> : <Finder />}
              {lost && <p class="lost" role="status">{lost}</p>}
              {net === "failed" && <div class="say" role="status"><p>We couldn't load the flights. Check your connection and try again.</p><button type="button" class="quiet" onClick={loadFlights}>Try again</button></div>}
              {ready && (
                <div class="tries">
                  <p class="hint">For example</p>
                  {examples(ready).map((hit) => <button type="button" class="place" key={hit.title} onClick={() => go(hit.go)}><KindIcon kind={hit.kind} /><span class="sub kind">{hit.kind[0]!.toUpperCase() + hit.kind.slice(1)}</span><span class="name">{hit.title}</span></button>)}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {!children && net !== "failed" && (
        <section class="tiles">
          <h2>A few to start with</h2>
          <div>{FLIGHT_STILLS.map((view) => <Tile key={view.id} net={ready} view={view} />)}</div>
        </section>
      )}
      <div class="end">
        <footer class="foot">Not affiliated with, or endorsed by, any airline or hotel company. {ready && `Flights tracked ${span(ready.from, ready.to)}. `}<button type="button" onClick={openAbout}>About and credits</button></footer>
        <p>Contains information from <a href="https://www.adsb.lol/">adsb.lol</a>, made available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>. Maps <a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></p>
      </div>
    </main>
  );
}

// --- Rows ---

/** Says where tracking misses flights. */
function Gap({ airports }: { airports: Airport[] }) {
  const missing = gap(airports);
  return missing && <Note title={missing.title} text={missing.text} />;
}

// --- What each search shows ---

interface Shown extends Page {
  body: ComponentChildren;
  onPick: (code: string) => void;
}

const LOOK: Look = { credit: { wide: 'Flights: <a href="https://www.adsb.lol/">adsb.lol</a> (ODbL)', narrow: '<a href="https://www.adsb.lol/">adsb.lol</a>' }, curved: true, closest: 7 };

function airport(net: Net, from: Spot): Shown {
  const { view } = getFlights();
  const { airline: code, chain } = view;
  const airline = net.airlines.get(code);
  const page = airportPage(net, from, view, destinationsFrom(net, from, code));
  const { all, list, airlines } = page;
  const toPlace = (to: string) => go({ to, by: "place" });
  const nothing = !all.length;
  return {
    ...page,
    onPick: (to) => { if (!from.airports.some((a) => a.code === to)) toPlace(to); },
    body: (
      <>
        {!airline && !nothing && (
          <div class="seg by" role="group" aria-label="List">
            <button type="button" aria-pressed={!airlines} onClick={() => tweak({ by: "place" })}>Destinations</button>
            <button type="button" aria-pressed={airlines} onClick={() => tweak({ by: "airline" })}>Airlines</button>
          </div>
        )}
        <Gap airports={from.airports} />
        {airline && <button type="button" class="text more" onClick={() => go({ from: "", to: "", by: "place" })}>See all of {airline.name}'s routes</button>}
        {nothing && (
          <div class="empty">
            <p>{airline ? `${airline.name} wasn't tracked flying from here regularly.` : "Either no airline flies from here regularly now, or nobody nearby was tracking planes."}</p>
            <div>{airline && <button type="button" class="solid" onClick={() => go({ airline: "" })}>See every airline</button>}<button type="button" class="quiet" onClick={goStart}>Search again</button></div>
          </div>
        )}
        {!nothing && !airlines && chain && !list.length && (
          <div class="empty"><p role="status">None of these places has {aChain(chain)} within {HOTEL} miles of the airport.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {count(all.length, "destination")}</button></div></div>
        )}
        {airlines
          ? page.who.map(({ airline, places, n }) => <Row key={airline.code} name={airline.name} sub={count(places, "destination")} right={aWeek(n)} onClick={() => go({ airline: airline.code, by: "place" })} />)
          : page.groups.map(([country, ds]) => (
            <section key={country}><Head text={country} right={ds.length.toLocaleString("en-US")} />{ds.map((d) => <Row key={d.to.code} id={d.to.code} {...placeWords(d, chain, code)} onClick={() => toPlace(d.to.code)} />)}</section>
          ))}
      </>
    ),
  };
}

/** The hotels where a route ends, and the way to them. */
function Hotels({ to }: { to: Spot }) {
  const { chain } = getFlights().view;
  const near = hotelsAt(to);
  if (!near) return null;
  const { airport } = near;
  const open = (chain: ChainId | "") => visitHotels(near.place || near.area, chain);
  const picked = chain && nearOf(airport, chain) ? chain : "";
  return (
    <section class="hotels">
      <h2>Hotels near {to.label}</h2>
      <div>{CHAINS.filter((c) => nearOf(airport, c.id)).map((c) => <button type="button" key={c.id} class={c.id === chain ? "on" : ""} aria-label={`${c.name}, ${count(nearOf(airport, c.id), "hotel")}`} onClick={() => open(c.id)}><Swatch chain={c.id} />{shortChain(c.id)} {nearOf(airport, c.id)}</button>)}</div>
      <button type="button" class="solid" onClick={() => open(picked)}>See {picked ? `${chainName(picked)} ` : ""}hotels {near.where}</button>
      <p class="sub">Counts are hotels within {HOTEL} miles of the airport.</p>
    </section>
  );
}

function route(net: Net, from: Spot, to: Spot): Shown {
  const { view } = getFlights();
  const page = routePage(net, from, to, view);
  const { stops } = page;
  return {
    ...page,
    onPick: (code) => { if (stops.some((s) => s.hub.code === code)) go({ to: code, airline: "" }); },
    body: (
      <>
        {!page.city && <Gap airports={page.mains} />}
        {page.pairs.map((p) => <section key={p.key}><Head text={p.heading} right={p.right} />{p.legs.map((l) => <Row key={l.airline.code} {...legWords(net, l)} onClick={() => go({ ...START, airline: l.airline.code, chain: view.chain })} />)}</section>)}
        {!page.pairs.length && (
          <>
            <div class="empty">
              <p>{page.why}</p>
              {page.others && <div><button type="button" class="solid" onClick={() => go({ airline: "" })}>See airlines that fly nonstop</button></div>}
            </div>
            {!!stops.length && <Head text="One stop, same airline" right={String(stops.length)} />}
            {stops.slice(0, 40).map((s) => <Row key={s.airline.code + s.hub.code} id={s.hub.code} {...stopWords(s)} onClick={() => go({ to: s.hub.code, airline: "" })} />)}
          </>
        )}
        <Hotels to={to} />
      </>
    ),
  };
}

function wholeAirline(net: Net, code: string): Shown {
  const { view } = getFlights();
  const { chain } = view;
  const page = airlinePage(net, code, view);
  const show = (from: string) => go({ from, airline: net.leaves(code, from) ? code : "" });
  return {
    ...page,
    onPick: show,
    body: (
      <>
        <Head text={chain ? `Most ${shortChain(chain)} hotels first` : "Most destinations first"} />
        {!page.list.length && <div class="empty"><p role="status">None of them.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {count(page.total, "airport")}</button></div></div>}
        {page.list.map((a) => <Row key={a.airport.code} id={a.airport.code} {...airportWords(a, chain)} onClick={() => show(a.airport.code)} />)}
      </>
    ),
  };
}

// --- The results screen ---

function Results({ net, page }: { net: Net; page: Shown }) {
  const { phone } = getState();
  const { view, menu, tall, mapProblem } = getFlights();
  const { from, to, airline, chain, by } = view;
  const [a, b, flown] = [net.spot(from), net.spot(to), net.airlines.get(airline)];
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (takesFocus() && (document.activeElement === document.body || document.activeElement === null)) title.current?.focus();
  }, [from, to, airline]);
  useLayoutEffect(() => { list.current?.scrollTo(0, 0); list.current?.parentElement?.scrollTo(0, 0); }, [from, to, airline, chain, by]);
  useEffect(() => { document.title = `${page.tab} · Pinpoints`; }, [page.tab]);
  // The map is told only when what it shows changes, not on every draw of the page.
  const scene = useMemo(() => page.scene, [net, from, to, airline, chain]);
  const late = age(net.to);
  const said = a && b ? `${a.label} to ${b.label}` : a ? a.label : flown!.name;
  return (
    <main class={`results fly${tall ? " tall" : ""}`}>
      <header>
        <button type="button" class="brand" aria-label="Pinpoints, start again" onClick={goStart}>Pinpoints</button>
        <SideSwitch />
        {phone
          ? <button type="button" class="field where" aria-label={`Search: ${said}. ${a && !b ? "Add a destination" : "Change"}`} onClick={openFind}><SearchIcon /><span>{said}</span><b>{a && !b ? "Add destination" : "Change"}</b></button>
          : <Finder />}
        {a ? <Drop menu="airline" text={flown?.name ?? "All airlines"} on={!!flown} /> : <Drop menu="from" text="From anywhere" on={false} />}
        <Drop menu="chain" text={chainText(chain)} on={!!chain} />
      </header>
      <div class="side"><div class="pane">
        <div class="total">
          <h1 ref={title} tabIndex={-1} aria-live="polite">{phone ? page.brief : page.title}</h1>
          {page.clear && <button type="button" class="text" onClick={() => tweak({ chain: "" })}>Clear</button>}
          {phone && <button type="button" class="text" aria-expanded={tall} onClick={() => setFlights({ tall: !tall })}>{tall ? "Show map" : "Full list"}</button>}
        </div>
        <div class="scroll" ref={list}>
          {late === "old" && <Note title={`These flights are from ${span(net.from, net.to)}.`} text="The weekly update hasn't come through since." />}
          {page.body}
          {phone && <Foot net={net} page={page} />}
        </div>
        {!phone && <Foot net={net} page={page} />}
      </div></div>
      <MapView scene={scene} look={LOOK} name={page.tab} problem={mapProblem} onProblem={(mapProblem) => setFlights({ mapProblem })} onPick={page.onPick} />
      {menu && <Menu key={menu} net={net} />}
    </main>
  );
}

const Foot = ({ net, page }: { net: Net; page: Shown }) => (
  <footer class="foot">{page.foot && `${page.foot} `}Flights tracked {span(net.from, net.to)}{holiday(net) ? ", a holiday week, so other weeks may differ" : ""}. Counts are approximate. <button type="button" onClick={openAbout}>About and credits</button></footer>
);

export function Flights() {
  const { phone } = getState();
  const { net, view, finding } = getFlights();
  const ready = net instanceof Net ? net : null;
  const gone = !!ready && age(ready.to) === "gone";
  const [from, to, airline] = [ready?.spot(view.from), ready?.spot(view.to), ready?.airlines.get(view.airline)];
  const asked = view.from || view.airline;
  const lost = !ready ? "" : view.from && !from ? `We don't know an airport with the code ${view.from}.` : view.to && !to ? `We don't know an airport with the code ${view.to}.` : view.airline && !airline ? "That airline wasn't tracked flying any route regularly in the last four weeks." : "";
  const page = ready && asked && !lost && !gone ? (from && to ? route(ready, from, to) : from ? airport(ready, from) : wholeAirline(ready, airline!.code)) : null;
  useEffect(() => { if (!page) document.title = "Flights · Pinpoints"; }, [!page]);
  if (gone) return <Start lost=""><div class="say" role="status"><p><b>Flights are out of date.</b> The last ones we have are from {span(ready.from, ready.to)}, too long ago to go by. Hotels are still up to date.</p></div></Start>;
  return (
    <>
      {page ? <Results net={ready!} page={page} /> : asked && !ready && net === "loading" ? <Waiting /> : <Start lost={lost} />}
      {phone && finding && <FindScreen />}
    </>
  );
}

const Waiting = () => <main class="start wait"><div class="lead"><div class="top"><p class="brand">Pinpoints</p><SideSwitch /></div><p class="say" role="status">Loading flights…</p></div></main>;
