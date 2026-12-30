// The Trains side: its start screen, and one results screen for a place, a route or a train company.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { CHAINS, chainColor, type ChainId } from "../../../shared/chains.ts";
import { pixelOn, STILL, TRAIN_STILLS } from "../../../shared/featured.ts";
import { areaId, boxAround } from "../../../shared/geo.ts";
import { BRITISH_WHOLE } from "../../../shared/trains.ts";
import { chainName } from "../filter.ts";
import { DownIcon, PlaneIcon, SearchIcon, TrainIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { MapView } from "../side/mapview.tsx";
import { Head, Note, Row } from "../side/rows.tsx";
import type { Dot, Look, Place, Scene } from "../side/scene.ts";
import { getState, HAS_FLIGHTS, switchTo, visit, visitHotels } from "../store.ts";
import { SideSwitch } from "../switch.tsx";
import { Finder, FindScreen, HINT, KindIcon } from "./finder.tsx";
import { Drop, Menu } from "./menu.tsx";
import { countryName, fastest, minutes, nearOf, nearTown, Net, stopsBetween, stretches, weekly, type Change, type Company, type Destination, type Feed, type Ride, type Spot, type Station, type Town, type Trip } from "./net.ts";
import { isNamed, isWhole, serviceOf, servicesAt, servicesOf, whole as end, type Service } from "./service.ts";
import { planesBetween, type Planes } from "./plane.ts";
import { dayShown, destinationsFrom, examples, getTrains, go, goStart, loadTrains, lostPlace, openAbout, openFind, setTrains, takesFocus, tweak, type Lost } from "./store.ts";
import { START } from "./view.ts";
import { clock, count, credit, day, dayLater, fullDay, list, long, names, often, remarks, staleRemark, the, WEEKDAYS } from "./words.ts";
import "../side/side.css";
import "./trains.css";

const shortChain = (chain: ChainId) => chainName(chain).replace(" Bonvoy", "");
const a = (word: string) => `${/^[AI]/.test(word) ? "an" : "a"} ${word}`;

/** How long a trip takes, darkest first, as the map and the list group them. */
const TIMES = [{ under: 120, name: "Under 2 hours", short: "Under 2h", color: "#083e47" }, { under: 240, name: "2 to 4 hours", short: "2 to 4h", color: "#2a8391" }, { under: 360, name: "4 to 6 hours", short: "4 to 6h", color: "#86bfc7" }, { under: Infinity, name: "Over 6 hours", short: "Over 6h", color: "#e3f1f2" }];
const timeOf = (d: Destination) => TIMES.findIndex((t) => d.best < t.under);

// --- The start screen ---

const LOOK: Look = { credit: { wide: "Timetables: the railways, under About and credits", narrow: "" }, curved: false, closest: 9 };

/** Trains over a still map, as one drawing. */
function Still({ net, view }: { net: Net; view: (typeof TRAIN_STILLS)[number] }) {
  const { path, dots, home } = useMemo(() => {
    const from = net.spot(view.from);
    const rides = from ? net.destinations(from).flatMap((d) => d.rides) : net.whole(view.company).lines.map((line) => ({ line, i: 0, j: line.stops.length - 1 }));
    const ends = from ? net.destinations(from).map((d) => d.stations[0]!) : net.whole(view.company).towns.map((t) => t.town.stations[0]!);
    return {
      path: stretches(rides).map((ends) => `M${ends.map((s) => pixelOn(view, s.lat, s.lon).join(" ")).join("L")}`).join(""),
      dots: ends.map((s) => pixelOn(view, s.lat, s.lon)).filter(([x, y]) => x > 0 && y > 0 && x < STILL.width && y < STILL.height),
      home: from && pixelOn(view, from.stations[0]!.lat, from.stations[0]!.lon),
    };
  }, [net]);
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

const coveredList = (net: Net) => list([...net.covered].map((cc) => the(countryName(cc))).sort((x, y) => x.replace("the ", "").localeCompare(y.replace("the ", ""), "en")));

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

interface Page {
  title: string;
  /** For the phone, where the search is already on screen above. */
  brief: string;
  /** The words for the browser's tab. */
  tab: string;
  body: ComponentChildren;
  scene: Scene;
  onPick: (id: string) => void;
  /** The files it shows trains from. */
  feeds: Feed[];
  clear?: boolean;
  /** Says what the colours on the map mean. */
  legend?: boolean;
}

/** A town on the map, at the station its trains use. */
const placeAt = (town: Town, at: Station): Place => ({ id: town.id, label: town.name, city: town.id, lat: at.lat, lon: at.lon });
const stationAt = (s: Station): Place => ({ id: s.town.id, label: s.label, city: s.id, lat: s.lat, lon: s.lon });
const linesOf = (rides: Ride[]): [Place, Place][] => stretches(rides).map(([p, q]) => [placeAt(p.town, p), placeAt(q.town, q)]);
const feedsOf = (rides: Ride[]) => [...new Set(rides.flatMap((r) => r.line.feeds))];
const colored = (chain: ChainId | "") => (chain ? { color: chainColor(chain) } : {});
const byLabel = (x: Destination, y: Destination) => (x.town.name < y.town.name ? -1 : 1);

const Remarks = ({ net, spots, feeds }: { net: Net; spots: Spot[]; feeds: Feed[] }) => <>{remarks(net, spots, feeds).map((r) => <Note key={r.title} title={r.title} text={r.text} />)}</>;

function placePage(net: Net, from: Spot): Page {
  const { view } = getTrains();
  const { company: id, chain } = view;
  const company = net.companies.get(id);
  const all = destinationsFrom(net, from, id);
  const picked = chain ? all.filter((d) => nearTown(d, chain)) : all;
  const by = company || !view.by || (view.by === "station" && from.stations.length < 2) ? "place" : view.by;
  const through = by === "route" ? servicesAt(net, from) : [];
  const [whole, counted] = [net.everyPlace(from.town.cc), net.covered.has(from.town.cc)];
  const word = chain && shortChain(chain);
  const own = from.stations.map((s) => ({ s, to: net.destinations(net.spot(s.id) ?? { ...from, stations: [s] }) })).filter((x) => x.to.length);
  const rides = all.flatMap((d) => d.rides);
  const toPlace = (to: string) => go({ to, by: "" });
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
  const lines: Scene = { key: `${from.id} ${id} route`, lines: true, routes: trackOf(through.map((t) => t.service)), dots: [...[...stops].map(([town, s]) => ({ place: placeAt(town, s), weight: 0.3 })), ...dots.filter((d) => d.main)], ...colored("") };
  const title = by === "route" ? `${count(through.length, "route")} through ${from.label}` : by === "station" ? `${from.label} has ${count(own.length, "long-distance station")}`
      : chain ? `${picked.length} of ${n} have ${a(word)} you can walk to`
        : !whole ? `Some of the places you can go from ${from.label}`
          : company ? `${company.name} goes to ${n} from ${from.label}` : `${n} by direct train from ${from.label}`;
  return {
    title,
    brief: by === "route" ? count(through.length, "route") : by === "station" ? count(own.length, "station") : chain ? title : whole ? `${n} by direct train` : "Some of its trains",
    tab: company ? `${company.name} from ${from.label}` : `Trains from ${from.label}`,
    clear: !!chain && by === "place",
    legend: !chain && by !== "route",
    feeds: feedsOf(rides),
    onPick: (to) => { const line = through.find((t) => markOf(t.service) === to); if (line) openService(line.service); else if (to === from.town.id) return; else if (by === "route" && !all.some((d) => d.town.id === to)) go({ ...START, from: to, chain }); else toPlace(to); },
    scene: by === "route" ? lines : { key: `${from.id} ${id}`, routes: linesOf(chain ? picked.flatMap((d) => d.rides) : rides), dots, ...colored(chain) },
    body: (
      <>
        {!company && (
          <div class="seg by" role="group" aria-label="List">
            <button type="button" aria-pressed={by === "place"} onClick={() => tweak({ by: "" })}>Places</button>
            <button type="button" aria-pressed={by === "route"} onClick={() => tweak({ by: "route" })}>Routes</button>
            {from.stations.length > 1 && <button type="button" aria-pressed={by === "station"} onClick={() => tweak({ by: "station" })}>Stations</button>}
          </div>
        )}
        <Remarks net={net} spots={[from]} feeds={feedsOf(rides)} />
        {from.id !== from.town.id && <button type="button" class="text more" onClick={() => go({ from: from.town.id })}>See every station in {from.town.name}</button>}
        {company && <button type="button" class="text more" onClick={() => go({ from: "", to: "", by: "" })}>See all of {company.name}'s trains</button>}
        {!all.length && <div class="empty"><p>{company ? `${company.name} has no long-distance train from here.` : "Trains end here, but none we have starts here."}</p><div><button type="button" class="solid" onClick={() => (company ? go({ company: "" }) : goStart())}>{company ? "See every company" : "Search again"}</button></div></div>}
        {by === "place" && !!all.length && !picked.length && <div class="empty"><p role="status">None of these places has {a(word)} within a mile of the station.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {n}</button></div></div>}
        {by === "place" && [...groups].sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0])).map(([name, ds]) => (
          <section key={name}><Head text={name} right={ds.length.toLocaleString("en-US")} />{ds.sort((x, y) => (chain ? nearTown(y, chain) - nearTown(x, chain) : y.n - x.n) || byLabel(x, y)).map((d) => (
            <Row key={d.town.id} id={d.town.id} name={d.town.name} sub={carriers(d)} right={chain ? `${nearTown(d, chain)} ${word}` : long(d.best)} under={chain ? long(d.best) : counted && net.covered.has(d.town.cc) && !net.near(from, net.spot(d.town.id)!) ? often(d.n) : ""} strong onClick={() => toPlace(d.town.id)} />
          ))}</section>
        ))}
        {by === "station" && own.sort((x, y) => y.to.length - x.to.length).map(({ s, to }) => (
          <Row key={s.id} name={s.name} sub={`To ${[...to].sort((x, y) => worth(y) - worth(x)).slice(0, 3).map((d) => d.town.name).join(", ")}`} right={count(to.length, "place")} onClick={() => go({ from: s.id, by: "" })} />
        ))}
        {by === "route" && !!through.length && <Head text="Busiest first" right={counted && through.some((t) => isWhole(t.service)) ? "Stopping here, each way" : ""} />}
        {by === "route" && through.map(({ service, n }) => <ServiceRow key={`${service.company.id} ${service.id}`} service={service} right={counted && isWhole(service) ? often(n) : ""} company />)}
      </>
    ),
  };
}

/** Britain's file leaves out most companies' slow trains, so a count of theirs would mislead. */
const tellable = (company: Company, cc: string) => cc !== "GB" || BRITISH_WHOLE.has(company.name);
/** Who goes there: the trains by name where they have one, and otherwise the companies. */
function carriers(d: Destination): string {
  const n = new Map<string, number>();
  for (const { line } of d.rides) { const name = isNamed(line) ? line.kind : line.company.name; n.set(name, (n.get(name) ?? 0) + line.runs.length); }
  return names([...n].sort((x, y) => y[1] - x[1]).map(([name]) => ({ name })));
}

/** One route in a list. `company` says whose it is, where the list has several. */
function ServiceRow({ service: s, right, company }: { service: Service; right: string; company?: boolean }) {
  const sub = [company && s.company.name, s.kind, s.named && s.endNames.join(" to "), !company && long(s.best), s.oneWay && "one way only"].filter(Boolean).join(", ");
  return <Row id={markOf(s)} name={s.name} sub={sub} right={right} onClick={() => openService(s)} />;
}
const markOf = (s: Service) => `line:${s.company.id}:${s.id}`;
const openService = (s: Service) => go({ ...START, company: s.company.id, line: s.id, chain: getTrains().view.chain });

/** Which places say most about a station: many trains, and not just the next town. */
const worth = (d: Destination) => d.n * Math.min(d.best, 150);
function busiestStation(from: Spot, rides: Ride[]): Station {
  const n = new Map<Station, number>();
  for (const { line, i } of rides) n.set(line.stops[i]!, (n.get(line.stops[i]!) ?? 0) + line.runs.length);
  return [...n].sort((x, y) => y[1] - x[1])[0]?.[0] ?? from.stations[0]!;
}

/** The hotels where a route ends, and the way to them. */
function Hotels({ stations }: { stations: Station[] }) {
  const { chain } = getTrains().view;
  const station = stations.find((s) => nearOf(s, chain)) ?? stations.find((s) => nearOf(s, ""));
  if (!station) return null;
  // The square around a mile's circle, so a count here is never more than the list it opens.
  const open = (chain: ChainId | "") => visitHotels(areaId(boxAround(station, 1.62)), chain);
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
  return (
    <div class="ways">
      <div class="way on"><span><TrainIcon />Train</span><b>{right}</b><span class="sub">{under}</span></div>
      {planes && <button type="button" class="way" onClick={() => visit(planes.url)}><span><PlaneIcon />Plane</span><b>{planes.n ? planes.n < 7 ? `about ${planes.n} a week` : `about ${Math.round(planes.n / 7)} a day` : "Nonstop"}</b><span class="sub">{count(planes.airlines, "airline")}, nonstop</span></button>}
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

const nonstop = (n: number) => (n ? count(n, "stop") : "Nonstop");
const keyOf = (t: Trip) => `${t.leaves} ${t.line.stops[t.i]!.id} ${t.line.company.id} ${t.run.number} ${t.line.stops[t.j]!.id} ${t.arrives}`;
const leavesAt = (t: Trip) => clock(t.leaves, t.line.stops[t.i]!.ahead);
const arrivesAt = (t: Trip) => clock(t.arrives, t.line.stops[t.j]!.ahead);
const named = ({ line, run, also }: Trip) => [[line.kind, run.number].filter(Boolean).join(" "), ...also].join(" with ");

/** Every stop of one train, with the time at each. */
function Stops({ trip }: { trip: Trip }) {
  const { line, i, j, leaves } = trip;
  const start = leaves - line.leaves[i]!;
  const { chain } = getTrains().view;
  return (
    <ol class="stops">
      {line.stops.slice(i, j + 1).map((s, n) => {
        const at = start + (n ? line.arrives[i + n]! : line.leaves[i]!);
        const only = n && n < j - i ? (line.use[i + n] === "1" ? "Get on only" : line.use[i + n] === "2" ? "Get off only" : "") : "";
        return <li key={`${n} ${s.id}`} class={n && n < j - i ? "" : "last"}><span>{clock(at, s.ahead)}</span><i /><span><button type="button" onClick={() => go({ ...START, from: s.town.id, chain })}>{s.label}</button>{(only || dayLater(at, s.ahead) || (chain && !!nearOf(s, chain))) && <span class="sub">{[dayLater(at, s.ahead), only, chain && nearOf(s, chain) ? `${nearOf(s, chain)} ${shortChain(chain)} nearby` : ""].filter(Boolean).join(", ")}</span>}</span></li>;
      })}
    </ol>
  );
}

function TripRow({ trip, open, many }: { trip: Trip; open: boolean; many: boolean }) {
  const later = dayLater(trip.arrives, trip.line.stops[trip.j]!.ahead);
  return (
    <div class={open ? "trip open" : "trip"}>
      <button type="button" class="row split" aria-expanded={open} onClick={() => setTrains({ open: open ? "" : keyOf(trip) })}>
        <span class="two"><span class="name bold">{leavesAt(trip)} to {arrivesAt(trip)}{later && <> <i>{later}</i></>}</span><span class="sub">{[named(trip), many && `${trip.line.stops[trip.i]!.name || trip.line.stops[trip.i]!.town.name} to ${trip.line.stops[trip.j]!.name || trip.line.stops[trip.j]!.town.name}`].filter(Boolean).join(", ")}</span></span>
        <span class="two right"><span class="bold">{long(trip.arrives - trip.leaves)}</span><span class="sub">{nonstop(stopsBetween(trip))}</span></span><DownIcon />
      </button>
      {open && <Stops trip={trip} />}
    </div>
  );
}

function Itinerary({ way }: { way: Change }) {
  const { first, then, wait, total } = way;
  const [on, off] = [first.line.stops[first.j]!, then.line.stops[then.i]!];
  const later = dayLater(then.arrives, then.line.stops[then.j]!.ahead);
  return (
    <article class="change">
      <h3><span>{leavesAt(first)} to {arrivesAt(then)}{later && <> <i>{later}</i></>}</span><span>{long(total)}</span></h3>
      <p><span>{leavesAt(first)}</span><span>{first.line.company.name} {named(first)} to {on.label}, {long(first.arrives - first.leaves)}</span></p>
      <p><span>{arrivesAt(first)}</span><span>{on === off ? `${long(wait)} to change at ${on.label}` : `${long(wait)} to get to ${off.label}`}</span></p>
      <p><span>{leavesAt(then)}</span><span>{then.line.company.name} {named(then)} to {then.line.stops[then.j]!.label}, {long(then.arrives - then.leaves)}</span></p>
    </article>
  );
}

/** The last answer, since the page asks again on every draw. */
let changes: { net: Net; key: string; ways: Change[]; day: number } | undefined;
function waysFor(net: Net, from: Spot, to: Spot, company: string, day: number): Change[] {
  const key = `${from.id} ${to.id} ${company}`;
  if (changes?.net !== net || changes.key !== key || changes.day !== day) changes = { net, key, day, ways: net.oneChange(from, to, day, company) };
  return changes.ways;
}

function routePage(net: Net, from: Spot, to: Spot): Page {
  const { view, open } = getTrains();
  const company = net.companies.get(view.company);
  const rides = net.rides(from, to, view.company);
  const day = dayShown();
  // Whether what is here is all there is, and whether each company's own trains at least are.
  const whole = net.allDirect(from, to);
  const counted = net.covered.has(from.town.cc) && net.covered.has(to.town.cc) && !net.near(from, to);
  const spots = [from, to];
  const tab = `${from.label} to ${to.label} by train`;
  const dayName = WEEKDAYS[day]!;

  if (!rides.length) {
    const ways = waysFor(net, from, to, view.company, day);
    const others = company ? net.rides(from, to).length : 0;
    const used = ways.flatMap((w): Ride[] => [w.first, w.then]);
    const hubs = [...new Map(ways.map((w) => [w.first.line.stops[w.first.j]!.town.id, w.first.line.stops[w.first.j]!])).values()];
    const best = Math.min(...ways.map((w) => w.total));
    const who = company ? `${company.name} ` : "";
    return {
      title: whole ? `No direct ${who}trains from ${from.label} to ${to.label}` : `We don't have a direct ${who}train from ${from.label} to ${to.label}`,
      brief: whole ? `No direct ${who}trains` : `No direct ${who}train that we have`, tab, feeds: feedsOf(used),
      onPick: (id) => { if (hubs.some((h) => h.town.id === id)) go({ to: id, company: "" }); },
      scene: { key: `${from.id}~${to.id} ${view.company} ${day}`, routes: linesOf(used), dots: [...hubs.filter((h) => !spots.some((s) => s.town === h.town)).map((h) => ({ place: placeAt(h.town, h), weight: 0.6 })), ...spots.map((s, i) => ({ place: { ...placeAt(s.town, s.stations.find((x) => used.some((r) => r.line.stops[i ? r.j : r.i] === x)) ?? s.stations[0]!), label: s.label }, weight: 1, main: true }))] },
      body: (
        <>
          {!!ways.length && <Compare from={from} to={to} right="1 change" under={`from ${long(best)}`} />}
          <Remarks net={net} spots={spots} feeds={feedsOf(used)} />
          {!!others && <div class="empty"><p>Other companies go there without a change.</p><div><button type="button" class="solid" onClick={() => go({ company: "" })}>See direct trains</button></div></div>}
          <Head text={`One change, on a ${dayName}`} />
          <DayPicker />
          {ways.map((way) => <Itinerary key={keyOf(way.first)} way={way} />)}
          {ways.length ? <p class="tip">You may need two tickets, so leave time in case the first train is late.</p>
            : <div class="empty"><p role="status">We didn't find a way there with one change on a {dayName} either. It may take two, or a night on the way.</p></div>}
          <Hotels stations={ways.length ? [ways[0]!.then.line.stops[ways[0]!.then.j]!] : to.stations} />
        </>
      ),
    };
  }

  const n = weekly(rides);
  const best = fastest(rides);
  const trips = net.tripsOn(rides, day);
  const opened = trips.find((t) => keyOf(t) === open);
  // By pair of stations, then by company and kind.
  const pairs = new Map<string, Ride[]>();
  for (const r of rides) { const key = `${r.line.stops[r.i]!.id} ${r.line.stops[r.j]!.id}`; pairs.set(key, [...(pairs.get(key) ?? []), r]); }
  const sorted = [...pairs.values()].map((own) => ({ own, n: weekly(own) })).sort((x, y) => y.n - x.n);
  const firms = [...new Set(rides.map((r) => r.line.company))];
  const kinds = (own: Ride[]) => {
    const by = new Map<string, Ride[]>();
    for (const r of own) by.set(`${r.line.company.id} ${r.line.kind}`, [...(by.get(`${r.line.company.id} ${r.line.kind}`) ?? []), r]);
    return [...by.values()].map((own) => ({ own, n: weekly(own) })).sort((x, y) => y.n - x.n);
  };
  const [on, off] = [sorted[0]!.own[0]!.line.stops[sorted[0]!.own[0]!.i]!, sorted[0]!.own[0]!.line.stops[sorted[0]!.own[0]!.j]!];
  const shown = opened ? [opened] : rides;
  const ends = opened ? [opened.line.stops[opened.i]!, opened.line.stops[opened.j]!] : [on, off];
  const between = opened ? opened.line.stops.slice(opened.i + 1, opened.j) : [];
  return {
    title: company ? `${company.name} runs direct trains from ${from.label} to ${to.label}` : !whole ? `Some of the direct trains from ${from.label} to ${to.label}` : `${count(firms.length, "company runs", "companies run")} direct trains from ${from.label} to ${to.label}`,
    brief: whole ? `${n % 7 && n < 14 ? count(n, "direct train") + " a week" : `${often(n).replace(" a day", "").replace("about", "About")} direct train${n === 7 ? "" : "s"} a day`}` : "Direct trains",
    tab, feeds: feedsOf(rides),
    onPick: () => {},
    scene: {
      key: `${from.id}~${to.id} ${view.company} ${opened ? open : ""}`, bold: !!opened, routes: linesOf(shown),
      dots: [...between.filter((s) => s.town !== from.town && s.town !== to.town).map((s) => ({ place: placeAt(s.town, s), weight: 0.3 })), ...ends.map((s, i) => ({ place: { ...placeAt(s.town, s), label: spots[i]!.town.name }, weight: 1, main: true }))],
    },
    body: (
      <>
        <Compare from={from} to={to} right={whole ? often(n) : "Direct"} under={`from ${long(best)}`} />
        <Remarks net={net} spots={spots} feeds={feedsOf(rides)} />
        {sorted.map(({ own, n }) => {
          const [x, y] = [own[0]!.line.stops[own[0]!.i]!, own[0]!.line.stops[own[0]!.j]!];
          return (
            <section key={`${x.id} ${y.id}`}>
              <Head text={sorted.length > 1 || x.name || y.name ? `${x.label} to ${y.label}` : "Who runs it"} right={whole && kinds(own).length > 1 ? often(n) : ""} />
              {kinds(own).map(({ own, n }) => {
                const { line } = own[0]!;
                const stops = own.map(stopsBetween);
                const [few, many] = [Math.min(...stops), Math.max(...stops)];
                return <Row key={`${line.company.id} ${line.kind}`} name={line.kind} sub={[line.kind !== line.company.name && line.company.name, few === many ? nonstop(few) : few ? `${few} to ${many} stops` : `Up to ${count(many, "stop")}`].filter(Boolean).join(". ")} right={counted ? often(n) : ""} under={`from ${long(Math.min(...own.map(minutes)))}`} onClick={() => openService(serviceOf(net, own.reduce((x, y) => (y.line.runs.length > x.line.runs.length ? y : x)).line))} />;
              })}
            </section>
          );
        })}
        <Head text={`${whole ? "Every train" : "Trains"} on a ${dayName}`} right={whole && trips.length ? String(trips.length) : ""} />
        <DayPicker />
        {trips.map((t) => <TripRow key={keyOf(t)} trip={t} open={t === opened} many={sorted.length > 1} />)}
        {!trips.length && <div class="empty"><p role="status">{whole ? "None" : "None that we have"} on a {dayName}. Pick another day.</p></div>}
        <Hotels stations={sorted.map(({ own }) => own[0]!.line.stops[own[0]!.j]!)} />
      </>
    ),
  };
}

/** Each stretch once, with every route that goes along it. */
function trackOf(services: Service[]): Scene["routes"] {
  const out = new Map<string, [Place, Place, { id: string; name: string }[]]>();
  for (const s of services) for (const [p, q] of s.track) {
    const key = [p.id, q.id].sort().join(" ");
    const known = out.get(key) ?? [placeAt(p.town, p), placeAt(q.town, q), []];
    known[2].push({ id: markOf(s), name: s.name });
    out.set(key, known);
  }
  return [...out.values()];
}

function companyPage(net: Net, id: string, lost: boolean): Page {
  const { chain, by } = getTrains().view;
  const company = net.companies.get(id)!;
  const { towns, lines } = net.whole(id);
  const services = servicesOf(net, id);
  const listed = by === "place" || chain ? "place" : "route";
  const near = (town: Town) => Math.max(...town.stations.map((s) => nearOf(s, chain)));
  const picked = chain ? towns.filter(({ town }) => near(town)) : towns;
  const word = chain && shortChain(chain);
  const most = Math.max(1, ...picked.map((t) => (chain ? near(t.town) : t.places)));
  const at = new Map<Town, Station>();
  for (const { stops } of lines) for (const s of stops) if (!at.has(s.town)) at.set(s.town, s);
  const spots = [...new Map(towns.map(({ town }) => [town.cc, town])).values()].map((town) => net.spot(town.id)!);
  const home = spots[0]!.town.cc;
  const places = count(towns.length, "place");
  return {
    title: chain ? `${picked.length} of ${company.name}'s ${places} have ${a(word)} you can walk to` : listed === "place" ? `${company.name} goes to ${places}` : `${company.name} runs ${count(services.length, "route")}`,
    brief: chain ? `${picked.length} of ${places} have ${a(word)}` : listed === "place" ? places : count(services.length, "route"),
    tab: `${company.name} trains`, clear: !!chain, feeds: feedsOf(lines.map(end)),
    onPick: (to) => { const s = services.find((x) => markOf(x) === to); if (s) openService(s); else go({ from: to, by: "" }); },
    scene: { key: id, lines: listed === "route", routes: trackOf(services), dots: picked.map(({ town, places }) => ({ place: placeAt(town, at.get(town)!), weight: Math.sqrt((chain ? near(town) : places) / most), ...(chain && { note: String(near(town)) }) })), ...colored(chain) },
    body: (
      <>
        {lost && <Note title="That route isn't in this timetable." text={`It may have changed. These are all of ${company.name}'s.`} />}
        {!chain && (
          <div class="seg by" role="group" aria-label="List">
            <button type="button" aria-pressed={listed === "route"} onClick={() => tweak({ by: "" })}>Routes</button>
            <button type="button" aria-pressed={listed === "place"} onClick={() => tweak({ by: "place" })}>Places</button>
          </div>
        )}
        {/* Only the railway's own remarks: it isn't about every country it reaches. */}
        <Remarks net={net} spots={spots.filter((s) => s.town.cc === home && (!net.covered.has(s.town.cc) || !tellable(company, home)))} feeds={feedsOf(lines.map(end))} />
        {listed === "route" && <><Head text="Busiest first" right={services.some(isWhole) ? "Each way" : ""} />{services.map((s) => <ServiceRow key={s.id} service={s} right={isWhole(s) ? often(s.n) : ""} />)}</>}
        {listed === "place" && <Head text={chain ? `Most ${word} hotels first` : "Best connected"} right={chain ? "" : "Direct to"} />}
        {!picked.length && <div class="empty"><p role="status">None of them.</p><div><button type="button" class="solid" onClick={() => tweak({ chain: "" })}>Show all {places}</button></div></div>}
        {listed === "place" && (chain ? [...picked].sort((x, y) => near(y.town) - near(x.town)) : picked).map(({ town, places }) => (
          <Row key={town.id} id={town.id} name={town.name} {...(chain ? { right: `${near(town)} ${word}`, under: count(places, "place"), strong: true } : { right: count(places, "place") })} onClick={() => go({ from: town.id, by: "" })} />
        ))}
      </>
    ),
  };
}

/** One route: its line, and every stop of one of its trains. */
function servicePage(net: Net, service: Service): Page {
  const { view, open } = getTrains();
  const { company, ends, chain } = { ...service, chain: view.chain };
  const [out, home] = service.ways;
  const back = (view.back && !!home.length) || !out.length;
  const rides = (back ? home : out).map(end);
  const days = WEEKDAYS.map((_, i) => net.tripsOn(rides, i));
  // Today, or the next day it runs.
  const today = dayShown();
  const day = view.day >= 0 ? view.day : ([0, 1, 2, 3, 4, 5, 6].map((n) => (today + n) % 7).find((d) => days[d]!.length) ?? today);
  const trips = days[day]!;
  const goes = (t: Trip) => ends.every((town) => t.line.stops.some((s) => s.town === town));
  // Without a choice, one that goes all the way, and of those the one with most stops.
  const trip = trips.find((t) => keyOf(t) === open) ?? [...trips].sort((x, y) => Number(goes(y)) - Number(goes(x)) || y.j - x.j)[0];
  const at = trip ? trips.indexOf(trip) : -1;
  const label = (t: Trip) => `${leavesAt(t)}, ${t.line.stops[0]!.town.name} to ${t.line.stops[t.j]!.town.name}`;
  const own = isWhole(service);
  const towns = new Map<Town, Station>();
  for (const s of trip?.line.stops ?? []) towns.set(s.town, s);
  const calls = new Set(towns.keys());
  for (const s of service.stops) if (!towns.has(s.town)) towns.set(s.town, s);
  const toward = back ? ends[0] : ends[1];
  const spots = [ends[0], ends[1]].map((t) => net.spot(t.id)!);
  const name = service.named ? service.name : `${company.name}, ${service.name}`;
  return {
    title: name, brief: name, tab: service.named ? `${service.name}, ${company.name}` : `${name} by train`, feeds: feedsOf(rides),
    onPick: (from) => go({ ...START, from, chain }),
    scene: {
      key: markOf(service), bold: true, routes: service.track.map(([p, q]) => [placeAt(p.town, p), placeAt(q.town, q)]), ...colored(chain),
      dots: [...towns].map(([town, s]) => ({ place: placeAt(town, s), weight: calls.has(town) ? 0.4 : 0.1, main: ends.includes(town), ...(chain && nearOf(s, chain) ? { note: String(nearOf(s, chain)) } : {}) })),
    },
    body: (
      <>
        <button type="button" class="text more" onClick={() => go({ ...START, company: company.id })}>See all of {company.name}'s routes</button>
        <dl class="facts">
          <div><dt>{service.kind || (service.named ? company.name : "Train")}</dt><dd>{service.endNames.join(" to ")}</dd></div>
          {own && <div><dt>{service.oneWay ? "One way only" : "Each way"}</dt><dd>{often(service.n)}</dd></div>}
          <div><dt>End to end</dt><dd>{long(service.best)}</dd></div>
        </dl>
        {own && service.through < service.total && <p class="tip">{service.named ? `${service.through ? often(service.through).replace(/^a/, "A") : "None"} of them go the whole way.` : `${often(service.total).replace(/^a/, "A")} counting those that only go part of the way.`}</p>}
        {!!service.also.length && <p class="tip">Some of its trains start or end in {list(service.also.slice(0, 4).map((t) => t.name))}.</p>}
        <Remarks net={net} spots={own ? spots.filter((s) => s.town.cc !== "GB") : spots} feeds={feedsOf(rides)} />
        {!!out.length && !!home.length && (
          <div class="seg by toward" role="group" aria-label="Direction">
            <button type="button" aria-pressed={!back} onClick={() => tweak({ back: false })}>To {ends[1].name}</button>
            <button type="button" aria-pressed={back} onClick={() => tweak({ back: true })}>To {ends[0].name}</button>
          </div>
        )}
        <DayPicker now={day} runs={days.map((d) => d.length)} />
        {trips.length > 1 && (
          <div class="pick">
            <button type="button" aria-label="Earlier train" disabled={at < 1} onClick={() => setTrains({ open: keyOf(trips[at - 1]!) })}><DownIcon /></button>
            <select aria-label="Train" value={trip && keyOf(trip)} onChange={(e) => setTrains({ open: e.currentTarget.value })}>{trips.map((t) => <option key={keyOf(t)} value={keyOf(t)}>{label(t)}</option>)}</select>
            <button type="button" aria-label="Later train" disabled={at > trips.length - 2} onClick={() => setTrains({ open: keyOf(trips[at + 1]!) })}><DownIcon /></button>
          </div>
        )}
        {trip ? <><Head text={`Every stop to ${trip.line.stops[trip.j]!.town.name}`} right={count(trip.line.stops.length, "stop")} /><Stops trip={trip} /></>
          : <div class="empty"><p role="status">It doesn't run to {toward.name} on a {WEEKDAYS[day]}. Pick another day.</p></div>}
      </>
    ),
  };
}

/** A place we have nothing for. It never says there are no trains, only that we don't have them. */
function lostPage(net: Net, lost: Lost): Page {
  const own = lost.name === lost.country;
  return {
    title: lost.whole ? `No long-distance trains from ${lost.name} in our data` : net.stale.has(lost.cc) ? `We can't show trains from ${the(lost.name)} right now` : own ? `We don't have train data for ${the(lost.country)} yet` : `We can't show trains from ${lost.name} yet`,
    brief: lost.whole ? "No long-distance trains here" : net.stale.has(lost.cc) ? "No train data right now" : "No train data here yet", tab: `Trains from ${lost.name}`, feeds: [], onPick: () => {},
    scene: { key: lost.id, routes: [], dots: [] },
    body: (
      <>
        {lost.whole
          ? <Note title="Only long-distance trains are here." text={`${lost.name} may still have local ones, or a station in the next town.`} />
          : net.stale.has(lost.cc) ? <Note {...staleRemark(lost.country)} />
          : net.covered.has(lost.cc) ? <Note title={`Some trains in ${the(lost.country)} are missing.`} text={net.gaps(lost.cc).join(" ")} />
          : <Note title={own ? "There may well be plenty of trains." : `We don't have train data for ${the(lost.country)} yet.`} text={`${own ? "" : "There may well be plenty of trains. "}We just haven't found a timetable we're allowed to publish.`} />}
        <div class="empty"><div>
          {!own && <button type="button" class="solid" onClick={() => visitHotels(lost.id, "")}>See hotels in {lost.name}</button>}
          {HAS_FLIGHTS && <button type="button" class="quiet" onClick={() => switchTo("flights")}>Look at flights</button>}
        </div></div>
        <Head text="Where we have trains" />
        <p class="tip">{coveredList(net)}, and the trains from there into the countries next door.</p>
      </>
    ),
  };
}

// --- The results screen ---

const Legend = () => <div class="legend" aria-hidden="true">{TIMES.map((t) => <span key={t.name}><i style={{ background: t.color }} />{getState().phone ? t.short : t.name}</span>)}</div>;

function Results({ net, page, said }: { net: Net; page: Page; said: string }) {
  const { phone } = getState();
  const { view, menu, tall, mapProblem, open } = getTrains();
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
      <MapView scene={scene} look={LOOK} name={page.tab} problem={mapProblem} onProblem={(mapProblem) => setTrains({ mapProblem })} onPick={page.onPick}>{page.legend && <Legend />}</MapView>
      {menu && <Menu key={menu} net={net} />}
    </main>
  );
}

function Foot({ page: { feeds } }: { page: Page }) {
  const weeks = [...new Set(feeds.map((f) => f.week))].sort();
  return (
    <footer class="foot">
      {!!feeds.length && `Long-distance trains only, in the ${weeks.length > 1 ? `weeks of ${day(weeks[0]!)} to ${day(weeks.at(-1)!)}` : `week of ${fullDay(weeks[0]!)}`}. Times are local. Check with the railway before you go. Timetables: ${credit(feeds)}. `}
      <button type="button" onClick={openAbout}>About and credits</button>
    </footer>
  );
}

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
  const page = ready && asked && !unknown && !waiting ? (lost ? lostPage(ready, lost) : from && to ? routePage(ready, from, to) : from ? placePage(ready, from) : service ? servicePage(ready, service) : companyPage(ready, company!.id, !!view.line)) : null;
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
