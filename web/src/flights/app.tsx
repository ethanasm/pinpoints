// The Flights side: its start screen, and one results screen for an airport, a route or an airline.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";
import { CHAINS, chainColor, type ChainId } from "../../../shared/chains.ts";
import { FLIGHT_STILLS, pixelOn, STILL } from "../../../shared/featured.ts";
import { areaId, boxAround } from "../../../shared/geo.ts";
import { chainName } from "../filter.ts";
import { SearchIcon, WarnIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { getState, visitHotels } from "../store.ts";
import { SideSwitch } from "../switch.tsx";
import { arc } from "./arcs.ts";
import { Finder, FindScreen, HINT, KindIcon } from "./finder.tsx";
import type { Dot, Scene } from "./map.ts";
import { hoverSpot, MapView } from "./mapview.tsx";
import { chainText, Drop, Menu } from "./menu.tsx";
import { bestNear, nearOf, Net, sharedCity, type Airport, type Destination, type Leg, type Spot } from "./net.ts";
import { destinationsFrom, examples, getFlights, go, goStart, loadFlights, openAbout, openFind, setFlights, takesFocus, tweak } from "./store.ts";
import { START } from "./view.ts";
import { age, aWeek, count, daysBefore, gap, holiday, names, span, UNCOUNTED } from "./words.ts";
import "./flights.css";

/** How near its airport a hotel has to be to count, in miles. tools/site/flights.ts counts them. */
const HOTEL = 40;
const shortChain = (chain: ChainId) => chainName(chain).replace(" Bonvoy", "");
const a = (word: string) => `${/^[AI]/.test(word) ? "an" : "a"} ${word}`;

// --- The start screen ---

/** Routes over a still map, as one drawing. */
function Still({ net, view }: { net: Net; view: (typeof FLIGHT_STILLS)[number] }) {
  const { paths, dots, home } = useMemo(() => {
    const from = net.spot(view.from);
    const routes: [Airport, Airport][] = from ? net.destinations(from).map((d) => [from.airports[0]!, d.to]) : net.whole(view.airline).routes.map((leg) => [leg.from, leg.to]);
    const ends = [...new Set(routes.flat())].map((a) => pixelOn(view, a.lat, a.lon));
    return {
      paths: routes.map(([a, b]) => `M${arc(a, b).map(([lon, lat]) => pixelOn(view, lat, lon).join(" ")).join("L")}`).join(""),
      dots: ends.filter(([x, y]) => x > 0 && y > 0 && x < STILL.width && y < STILL.height),
      home: from && pixelOn(view, from.airports[0]!.lat, from.airports[0]!.lon),
    };
  }, [net]);
  return (
    <svg viewBox={`0 0 ${STILL.width} ${STILL.height}`} preserveAspectRatio="xMidYMid slice">
      <path d={paths} fill="none" stroke="#0e6470" stroke-width={view.airline ? 0.6 : 0.9} stroke-opacity={view.airline ? 0.35 : 0.5} />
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
    const id = setTimeout(() => void import("./map.ts").catch(() => {}), 1500);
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

function Row({ code, name, tag, sub, right, under, strong, onClick }: { code?: string; name: string; tag?: string; sub?: string; right?: string; under?: string; strong?: boolean; onClick: () => void }) {
  const light = code ? { onMouseEnter: () => hoverSpot(code), onMouseLeave: () => hoverSpot(""), onBlur: () => hoverSpot("") } : {};
  return (
    <button type="button" class="row split" onClick={onClick} {...light}>
      <span class="two"><span class="name">{name}{tag && <> <i>{tag}</i></>}</span>{sub && <span class="sub">{sub}</span>}</span>
      {(right || under) && <span class="two right"><span class={strong ? "bold" : "sub"}>{right}</span>{under && <span class="sub">{under}</span>}</span>}
    </button>
  );
}
const Head = ({ text, right }: { text: string; right?: string }) => <h2 class="chain"><span>{text}</span><span class="sub">{right}</span></h2>;

const place = (d: Destination, onClick: () => void, chain: ChainId | "", airline: string) => (
  <Row key={d.to.code} code={d.to.code} name={d.to.label} tag={d.to.code} sub={airline ? (d.n ? "" : UNCOUNTED) : d.n ? names(d.legs) : `${names(d.legs)}. ${UNCOUNTED.toLowerCase()}`} {...(chain ? { right: `${nearOf(d.to, chain)} ${shortChain(chain)}`, under: aWeek(d.n), strong: true } : { right: aWeek(d.n) })} onClick={onClick} />
);

function Note({ airports }: { airports: Airport[] }) {
  const missing = gap(airports);
  return missing && <div class="note" role="note"><WarnIcon /><p><b>{missing.title}</b> {missing.text}</p></div>;
}

// --- What each search shows ---

interface Page {
  title: string;
  /** For the phone, where the search is already on screen above. */
  brief: string;
  /** The words for the browser's tab. */
  tab: string;
  body: ComponentChildren;
  scene: Scene;
  onPick: (code: string) => void;
  foot?: string;
  clear?: boolean;
}

const dotsFor = (list: { airport: Airport; size: number }[], mains: Airport[], chain: ChainId | ""): Dot[] => {
  const top = Math.max(1, ...list.map((l) => l.size));
  return [
    ...list.filter((l) => !mains.includes(l.airport)).map(({ airport, size }) => ({ airport, weight: Math.sqrt(size / top), ...(chain && { note: String(nearOf(airport, chain)) }) })),
    ...mains.map((airport) => ({ airport, weight: 1, main: true })),
  ];
};
const colored = (chain: ChainId | "") => (chain ? { color: chainColor(chain) } : {});

function airportPage(net: Net, from: Spot): Page {
  const { view } = getFlights();
  const { airline: code, chain, by } = view;
  const airline = net.airlines.get(code);
  const all = destinationsFrom(net, from, code);
  const list = chain ? all.filter((d) => nearOf(d.to, chain)) : all;
  const toPlace = (to: string) => go({ to, by: "place" });
  const airlines = by === "airline" && !airline;
  const who = net.airlinesFrom(from);

  const groups = new Map<string, Destination[]>();
  for (const d of list) groups.set(d.to.country, [...(groups.get(d.to.country) ?? []), d]);
  const own = from.airports[0]!.country;
  const byHotels = (a: Destination, b: Destination) => (chain ? nearOf(b.to, chain) - nearOf(a.to, chain) : 0);
  const word = chain && shortChain(chain);
  const nothing = !all.length;

  const title = nothing ? `No regular nonstop flights tracked from ${from.label}`
    : chain && !airlines ? `${list.length} of ${count(all.length, "nonstop destination")} have ${a(word)}`
      : airline ? `${airline.name} flies nonstop to ${count(all.length, "place")} from ${from.label}`
        : airlines ? `${count(who.length, "airline")} ${who.length === 1 ? "flies" : "fly"} nonstop from ${from.label}` : `${count(all.length, "nonstop destination")} from ${from.label}`;
  const brief = nothing ? "No regular nonstop flights" : chain && !airlines ? title : airlines ? count(who.length, "airline") : count(all.length, "nonstop destination");
  const max = list.map((d) => ({ airport: d.to, size: chain ? nearOf(d.to, chain) : d.n || 1 }));
  return {
    title, brief,
    tab: airline ? `${airline.name} from ${from.label}` : `Flights from ${from.label}`,
    clear: !!chain && !airlines,
    onPick: (to) => { if (!from.airports.some((a) => a.code === to)) toPlace(to); },
    scene: { key: `${from.code} ${code}`, routes: list.flatMap((d) => [...new Set(d.legs.map((l) => l.from))].map((a): [Airport, Airport] => [a, d.to])), dots: dotsFor(max, from.airports, chain), ...colored(chain) },
    body: (
      <>
        {!airline && !nothing && (
          <div class="seg by" role="group" aria-label="List">
            <button type="button" aria-pressed={!airlines} onClick={() => tweak({ by: "place" })}>Destinations</button>
            <button type="button" aria-pressed={airlines} onClick={() => tweak({ by: "airline" })}>Airlines</button>
          </div>
        )}
        <Note airports={from.airports} />
        {airline && <button type="button" class="text more" onClick={() => go({ from: "", to: "", by: "place" })}>See all of {airline.name}'s routes</button>}
        {nothing && (
          <div class="empty">
            <p>{airline ? `${airline.name} wasn't tracked flying from here regularly.` : "Either no airline flies from here regularly now, or nobody nearby was tracking planes."}</p>
            <div>{airline && <button type="button" class="solid" onClick={() => go({ airline: "" })}>See every airline</button>}<button type="button" class="quiet" onClick={goStart}>Search again</button></div>
          </div>
        )}
        {!nothing && !airlines && !list.length && (
          <div class="empty"><p role="status">None of these places has {a(word)} within {HOTEL} miles of the airport.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {count(all.length, "destination")}</button></div></div>
        )}
        {airlines
          ? who.map(({ airline, places, n }) => <Row key={airline.code} name={airline.name} sub={count(places, "destination")} right={aWeek(n)} onClick={() => go({ airline: airline.code, by: "place" })} />)
          : [...groups].sort((a, b) => Number(b[0] === own) - Number(a[0] === own) || b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).map(([country, ds]) => (
            <section key={country}><Head text={country} right={ds.length.toLocaleString("en-US")} />{[...ds].sort(byHotels).map((d) => place(d, () => toPlace(d.to.code), chain, code))}</section>
          ))}
      </>
    ),
  };
}

/** The hotels where a route ends, and the way to them. */
function Hotels({ to }: { to: Spot }) {
  const { chain } = getFlights().view;
  const airport = bestNear(to);
  if (!nearOf(airport, "")) return null;
  const open = (chain: ChainId | "") => visitHotels(airport.place || areaId(boxAround(airport, 64)), chain);
  const picked = chain && nearOf(airport, chain) ? chain : "";
  return (
    <section class="hotels">
      <h2>Hotels near {to.label}</h2>
      <div>{CHAINS.filter((c) => nearOf(airport, c.id)).map((c) => <button type="button" key={c.id} class={c.id === chain ? "on" : ""} aria-label={`${c.name}, ${count(nearOf(airport, c.id), "hotel")}`} onClick={() => open(c.id)}><Swatch chain={c.id} />{shortChain(c.id)} {nearOf(airport, c.id)}</button>)}</div>
      <button type="button" class="solid" onClick={() => open(picked)}>See {picked ? `${chainName(picked)} ` : ""}hotels {airport.place ? "in" : "near"} {airport.city.split(" (")[0]}</button>
      <p class="sub">Counts are hotels within {HOTEL} miles of the airport.</p>
    </section>
  );
}

function routePage(net: Net, from: Spot, to: Spot): Page {
  const { view } = getFlights();
  const pairs = net.between(from, to, view.airline);
  const airline = net.airlines.get(view.airline);
  const legs = pairs.flatMap((p) => p.legs);
  const airlines = new Set(legs.map((l) => l.airline)).size;
  const total = pairs.reduce((n, p) => n + p.n, 0);
  const stops = legs.length ? [] : net.oneStop(from, to, view.airline);
  const city = sharedCity(from, to);
  const others = !legs.length && airline ? net.between(from, to).length : 0;
  const many = from.airports.length > 1 || to.airports.length > 1;
  const heading = (p: (typeof pairs)[number]) => (from.airports.length > 1 ? `${p.from.label} to ${p.to.label}` : `To ${p.to.label}`);
  const flier = (l: Leg) => <Row key={l.airline.code} name={l.airline.name} sub={l.n ? `Last seen ${daysBefore(net.to, l.quiet)}` : UNCOUNTED} right={aWeek(l.n)} onClick={() => go({ ...START, airline: l.airline.code, chain: view.chain })} />;
  const mains = legs.length ? [...new Set(pairs.flatMap((p) => [p.from, p.to]))] : [from.airports[0]!, to.airports[0]!];
  const hubs = [...new Set(stops.map((s) => s.hub))];
  const fliers = new Set(stops.map((s) => s.airline)).size;
  const title = legs.length
    ? airline ? `${airline.name} flies nonstop from ${from.label} to ${to.label}` : `${count(airlines, "airline")} ${airlines === 1 ? "flies" : "fly"} nonstop from ${from.label} to ${to.label}`
    : `No regular nonstop ${airline ? `${airline.name} ` : ""}flights tracked from ${from.label} to ${to.label}`;
  return {
    title,
    brief: legs.length ? `${count(airlines, "airline")} nonstop${total ? `, ${aWeek(total)}` : ""}` : `No regular nonstop ${airline ? `${airline.name} ` : ""}flights`,
    tab: `${from.label} to ${to.label}`,
    onPick: (code) => { const hub = hubs.find((h) => h.code === code); if (hub) go({ to: code, airline: "" }); },
    ...(stops.length && { foot: "We don't check connection times, so look these up with the airline." }),
    scene: {
      key: `${from.code}-${to.code} ${view.airline}`, bold: !!legs.length,
      routes: legs.length ? pairs.map((p): [Airport, Airport] => [p.from, p.to]) : hubs.flatMap((h): [Airport, Airport][] => [[from.airports[0]!, h], [h, to.airports[0]!]]),
      dots: dotsFor(stops.map((s) => ({ airport: s.hub, size: Math.min(s.first, s.then) })), mains, ""),
    },
    body: (
      <>
        {!city && <Note airports={legs.length ? mains : [...from.airports, ...to.airports]} />}
        {pairs.map((p) => <section key={p.from.code + p.to.code}>{many ? <Head text={heading(p)} right={p.legs.length > 1 ? aWeek(p.n) : ""} /> : <Head text="Nonstop" right={p.legs.length > 1 ? aWeek(p.n) : ""} />}{p.legs.map(flier)}</section>)}
        {!legs.length && (
          <>
            <div class="empty">
              <p>{city ? `Both airports serve ${city}. Flights between them are nearly always planes being moved, so we leave them out.` : `${airline ? `${airline.name} wasn't` : "No airline was"} tracked flying this regularly in the four weeks to ${daysBefore(net.to, 0)}.${stops.length ? ` ${count(fliers, "airline")} ${fliers === 1 ? "flies" : "fly"} both legs with one stop.` : " We didn't find one airline that gets there with one stop either."}`}</p>
              {!!others && <div><button type="button" class="solid" onClick={() => go({ airline: "" })}>See airlines that fly nonstop</button></div>}
            </div>
            {!!stops.length && <Head text="One stop, same airline" right={String(stops.length)} />}
            {stops.slice(0, 40).map((s) => <Row key={s.airline.code + s.hub.code} code={s.hub.code} name={s.airline.name} sub={`Change in ${s.hub.label}`} right={`${aWeek(s.first).replace(" a week", "")}, then`} under={aWeek(s.then)} onClick={() => go({ to: s.hub.code, airline: "" })} />)}
          </>
        )}
        <Hotels to={to} />
      </>
    ),
  };
}

const leaving = (places: number) => (places ? count(places, "destination") : "Arrivals only");
function airlinePage(net: Net, code: string): Page {
  const { chain } = getFlights().view;
  const airline = net.airlines.get(code)!;
  const { airports, routes } = net.whole(code);
  const list = chain ? airports.filter((a) => nearOf(a.airport, chain)) : airports;
  const word = chain && shortChain(chain);
  const open = new Set(list.map((l) => l.airport));
  // Nothing of this airline's leaves an airport it only lands at, so that one opens with every airline.
  const show = (from: string) => go({ from, ...(!list.find((l) => l.airport.code === from)?.places && { airline: "" }) });
  return {
    title: chain ? `${list.length} of ${airline.name}'s ${count(airports.length, "airport")} have ${a(word)} nearby` : `${airline.name} flies to ${count(airports.length, "airport")} on ${count(routes.length, "nonstop route")}`,
    brief: chain ? `${list.length} of ${count(airports.length, "airport")} have ${a(word)}` : `${count(airports.length, "airport")}, ${count(routes.length, "route")}`,
    tab: `${airline.name} routes`,
    clear: !!chain,
    ...(airline.also.length && { foot: `Includes ${new Intl.ListFormat("en-US").format(airline.also)}.` }),
    onPick: show,
    scene: { key: code, routes: routes.filter((r) => open.has(r.from) && open.has(r.to)).map((r): [Airport, Airport] => [r.from, r.to]), dots: dotsFor(list.map((l) => ({ airport: l.airport, size: chain ? nearOf(l.airport, chain) : l.places })), [], chain), ...colored(chain) },
    body: (
      <>
        <Head text={chain ? `Most ${word} hotels first` : "Most destinations first"} />
        {!list.length && <div class="empty"><p role="status">None of them.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {count(airports.length, "airport")}</button></div></div>}
        {(chain ? [...list].sort((a, b) => nearOf(b.airport, chain) - nearOf(a.airport, chain)) : list).map(({ airport, places }) => (
          <Row key={airport.code} code={airport.code} name={airport.label} tag={airport.code} {...(chain ? { right: `${nearOf(airport, chain)} ${word}`, under: leaving(places), strong: true } : { right: leaving(places) })} onClick={() => show(airport.code)} />
        ))}
      </>
    ),
  };
}

// --- The results screen ---

function Results({ net, page }: { net: Net; page: Page }) {
  const { phone } = getState();
  const { view, menu, tall } = getFlights();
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
          {late === "old" && <div class="note" role="note"><WarnIcon /><p><b>These flights are from {span(net.from, net.to)}.</b> The weekly update hasn't come through since.</p></div>}
          {page.body}
          {phone && <Foot net={net} page={page} />}
        </div>
        {!phone && <Foot net={net} page={page} />}
      </div></div>
      <MapView scene={scene} name={page.tab} onPick={page.onPick} />
      {menu && <Menu key={menu} net={net} />}
    </main>
  );
}

const Foot = ({ net, page }: { net: Net; page: Page }) => (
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
  const page = ready && asked && !lost && !gone ? (from && to ? routePage(ready, from, to) : from ? airportPage(ready, from) : airlinePage(ready, airline!.code)) : null;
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
