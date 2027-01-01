// Explore: everywhere nonstop from one place or two, by hotel program, time in the air, alliance and typical weather.
import { useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";
import { FootNote } from "../about.tsx";
import { shortChain } from "../filter.ts";
import type { Place } from "../flights/explore.ts";
import { Net, type Spot } from "../flights/net.ts";
import { getFlights, go as goFlights } from "../flights/store.ts";
import { START as NO_FLIGHTS } from "../flights/view.ts";
import { age, count, gap, holiday, span } from "../flights/words.ts";
import { CalendarIcon, CloseIcon, DownIcon, NextIcon, PlusIcon, SlidersIcon, SunIcon, WarnIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { Card, Chips, Results, Start } from "../shell/shell.tsx";
import type { MapLook } from "../shell/frame.tsx";
import { hoverPlace, useLines } from "../side/onmap.tsx";
import { flightItem } from "../saved.ts";
import { Heart } from "../saved/heart.tsx";
import { getState, openSearch, visitHotels } from "../store.ts";
import { ExploreMenu } from "./menu.tsx";
import { anyOf, cardOf, explorePage, freeView, MONTHS, plainView, rowWords, spotWords, took, type ExplorePage, type Know } from "./page.ts";
import { getExplore, go, goStart, canOffer, known, pro, retry, setExplore, settle, tweak, watchAccess, type ExploreState } from "./store.ts";
import { EXAMPLES, LEAD, MOST_PLACES, OVER, writeExplore } from "./view.ts";
import "../flights/flights.css";
import "./explore.css";

declare const __SAVED__: boolean;
declare const __ORIGINS__: [code: string, name: string][];

const LINES = { curved: true, closest: 5.5 };
const FLIGHTS = 'Flights: <a href="https://www.adsb.lol/">adsb.lol</a> (ODbL)';
const WEATHER = 'Weather: <a href="https://meteostat.net/">Meteostat</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)';
const look = (label: string, weather = false): MapLook => ({ ground: "night", credit: weather ? `${FLIGHTS} | ${WEATHER}` : FLIGHTS, label });

function ExploreStart({ net, lost = "", children }: { net: Net | null; lost?: string; children?: preact.ComponentChildren }) {
  const tries = useMemo(() => (net ? EXAMPLES.flatMap((code) => net.spot(code) ?? []).map((spot): [string, string] => [spot.code, spotWords(spot)]) : __ORIGINS__).map(([code, name]) => ({ name, go: () => go({ from: [code], to: "" }) })), [net]);
  return (
    <Start title="Where can you go?" lead={LEAD} over={OVER} tries={children ? [] : tries}
      look={{ credit: FLIGHTS, label: "The world, with the flights from San Francisco" }} {...(lost && { lost })}
      credit={<p>{net && `Flights tracked ${span(net.from, net.to)}. `}Contains information from <a href="https://www.adsb.lol/">adsb.lol</a>, made available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</p>}>
      {children}
    </Start>
  );
}

// --- What was asked ---

const Drop = ({ menu, text, on = false, icon, end = true }: { menu: ExploreState["menu"]; text: string; on?: boolean; icon?: preact.ComponentChildren; end?: boolean }) => (
  <button type="button" class={on ? "opens on" : "opens"} aria-haspopup="dialog" aria-expanded={getExplore().menu === menu} onClick={() => setExplore({ menu })}>{icon}<span>{text}</span>{end && <DownIcon />}</button>
);

function Asked({ know, page }: { know: Know; page: ExplorePage }) {
  const { view } = getExplore();
  const others = Number(!!view.airline) + Number(!!view.alliance && know.extra.alliances);
  return (
    <Chips label="Filters">
      <Drop menu="chain" text={view.chains.length ? anyOf(view) : "Any hotel program"} on={view.chains.length > 0} />
      {know.extra.times && <Drop menu="time" text={view.most ? `${took(view.most)} or less` : "Any flight time"} on={!!view.most} />}
      {know.climate.there && <Drop menu="month" icon={<CalendarIcon />} text={view.month ? `${MONTHS[view.month - 1]}${[view.warm && ", warm", view.dry && ", dry"].filter(Boolean).join("")}` : "Any month"} on={!!view.month} />}
      <Drop menu="more" icon={<SlidersIcon />} end={false} text={others ? `More filters (${others})` : "More filters"} on={others > 0} />
      {(view.chains.length > 0 || !!view.most || !!view.month || others > 0) && <button type="button" class="text" onClick={() => go(plainView(view))}>Clear</button>}
    </Chips>
  );
}

/** Two places to leave from, each with a way to take it off. */
function Origins({ from }: { from: Spot[] }) {
  if (from.length < MOST_PLACES) return null;
  return (
    <div class="origins" role="group" aria-label="Leaving from">
      {from.map((spot) => <span key={spot.code}><b>{spotWords(spot)}</b><button type="button" aria-label={`Remove ${spot.label}`} onClick={() => go({ from: from.filter((f) => f !== spot).map((f) => f.code), to: "" })}><CloseIcon size={12} /></button></span>)}
    </div>
  );
}

// --- The list ---

const lights = (id: string) => ({ onMouseEnter: () => hoverPlace(id), onMouseLeave: () => hoverPlace(""), onFocus: (event: { currentTarget: HTMLElement }) => { if (event.currentTarget.matches(":focus-visible")) hoverPlace(id); }, onBlur: () => hoverPlace("") });
const rowOf = (code: string) => document.querySelector<HTMLElement>(`.list [data-place="${CSS.escape(code)}"]`);

function Row({ know, page, place, most }: { know: Know; page: ExplorePage; place: Place; most: number }) {
  const { view, unit } = getExplore();
  const { name, tag, sub, right, n } = rowWords(know, place, page.from, view, unit);
  const on = place.code === view.to;
  return (
    <button type="button" class={on ? "row on" : "row"} data-place={place.code} aria-current={on || undefined} onClick={() => go({ to: place.code })} {...lights(place.airports[0]!.airport.code)}>
      <span class="two"><b>{name} <i>{tag}</i></b><span class="sub">{sub}</span></span>
      <span class="right">{!!n && <span class="often" style={{ width: `${Math.max(3, (n / most) * 100)}%` }} />}<b>{right}</b></span>
    </button>
  );
}

const PART = { programs: "several hotel programs at once", places: "a second city", alliance: "alliances", time: "flight time", weather: "warm and dry" };
/** What Pro would show, by its real count, and the way back to what is free. It never starts a payment. */
function Preview({ page }: { page: ExplorePage }) {
  const { view } = getExplore();
  const { sure } = pro();
  // Someone whose Pro has just ended may have renewed it, so they are offered it only once that is known.
  const offered = useRef(false);
  if (sure !== "asking") offered.current = sure === "yes";
  const needs = `${page.more > 0 || !page.all.length ? "" : "These are all of the matches. "}Part of Pro: ${new Intl.ListFormat("en-US").format(page.parts.map((part) => PART[part]))}.`;
  return (
    <section class="preview" aria-label="Pinpoints Pro">
      <p>{page.more > 0 && <b>{page.more.toLocaleString("en-US")} more {page.more === 1 ? "match" : "matches"}. </b>}{needs}</p>
      {sure === "no" ? <p class="sub">We couldn't check whether you have Pro. Reload the page to try again.</p>
        : !offered.current ? <p class="sub">Checking whether you have Pro…</p>
        // It stays in its place while that is asked, or the press that brought someone back to the page would be lost.
        : page.more > 0 && <a class="solid" href={`/account${writeExplore(view)}`} aria-disabled={sure === "asking" || undefined} onClick={async (event) => {
          if (sure === "yes") return;
          event.preventDefault();
          const { href } = event.currentTarget;
          // Not for someone who meanwhile looks at something else.
          if ((await canOffer()) && getExplore().view === view) location.assign(href);
        }}>{sure === "asking" ? "Checking whether you have Pro…" : `Unlock all ${page.all.length.toLocaleString("en-US")} matches with Pro`}</a>}
      <button type="button" class="text" onClick={() => go(freeView(view))}>Return to Free Atlas</button>
    </section>
  );
}

/** When it worked it goes, and the focus with it, so that moves to the title. */
function Again() {
  const button = useRef<HTMLButtonElement>(null);
  const { again } = getExplore();
  useLayoutEffect(() => {
    const own = button.current;
    return () => { if (own && own === document.activeElement) document.querySelector<HTMLElement>(".title h1")?.focus({ preventScroll: true }); };
  }, []);
  return <button type="button" class="text" ref={button} aria-disabled={again || undefined} onClick={retry}>{again ? "Trying again…" : "Try again"}</button>;
}

const IGNORED = { alliance: "airline alliance", most: "flight time", weather: "weather" };
function Notes({ know, page }: { know: Know; page: ExplorePage }) {
  const { net } = know;
  const { view } = getExplore();
  const missing = gap(page.from.flatMap((f) => f.airports));
  const may = [page.untimed && `${count(page.untimed, "other place")} may fit, but no flight time is known.`, page.unknown && `${count(page.unknown, "other place")} may fit, but the typical weather is unknown.`].filter(Boolean);
  return (
    <>
      {age(net.to) === "old" && <div class="note" role="note"><WarnIcon /><p><b>These flights are from {span(net.from, net.to)}.</b> The weekly update hasn't come through since.</p></div>}
      {missing && <div class="note" role="note"><WarnIcon /><p><b>{missing.title}</b> {missing.text}</p></div>}
      {page.ignored.length > 0 && <div class="note" role="note"><WarnIcon /><p><b>Not filtered by {new Intl.ListFormat("en-US", { type: "disjunction" }).format(page.ignored.map((i) => IGNORED[i]))}.</b> That isn't available right now. <Again /></p></div>}
      {!!view.month && know.climate.there && <p class="typical"><SunIcon /><span><b>Typical {MONTHS[view.month - 1]} weather</b><span class="sub">Averages of {know.climate.years?.join("–")}, not a forecast. <a href="https://meteostat.net/">Meteostat</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)</span></span></p>}
      {may.length > 0 && <p class="sub may">{may.join(" ")}</p>}
    </>
  );
}

function List({ know, page }: { know: Know; page: ExplorePage }) {
  const { view } = getExplore();
  const most = Math.max(1, ...page.shown.map((p) => rowWords(know, p, page.from, view, "F").n));
  return (
    <>
      <Notes know={know} page={page} />
      {!page.all.length && (
        <div class="empty">
          <p role="status">{page.filtered ? "No nonstop routes match every active filter." : "Either no airline flies from here regularly now, or nobody nearby was tracking planes."}</p>
          <div>{page.loosen.filter((l) => l.n).slice(0, 3).map((l, i) => <button type="button" key={l.text} class={i ? "quiet" : "solid"} onClick={() => go(l.view)}>{l.text} ({l.n.toLocaleString("en-US")})</button>)}
            {page.filtered && !page.preview && writeExplore(plainView(view)) !== writeExplore({ ...view, to: "" }) && <button type="button" class="quiet" onClick={() => go(plainView(view))}>Clear all filters</button>}</div>
        </div>
      )}
      {page.shown.map((place) => <Row key={place.code} know={know} page={page} place={place} most={most} />)}
      {page.preview && <Preview page={page} />}
    </>
  );
}

// --- A place, opened ---

/** Shuts the card and puts the focus back on its row. */
function shut(): void {
  const { to } = getExplore().view;
  go({ to: "" });
  (rowOf(to) ?? document.querySelector<HTMLElement>(".title h1"))?.focus({ preventScroll: true });
}

/** The route there, to save. */
const saves = (from: Spot, place: Place) => flightItem({ ...NO_FLIGHTS, from: from.code, to: place.code }, `${from.label} to ${place.label}`);

function PlaceCard({ know, page, place }: { know: Know; page: ExplorePage; place: Place }) {
  const { view, unit } = getExplore();
  const words = cardOf(know, place, page.from, view, unit);
  const order = page.shown.map((p) => p.code);
  const at = order.indexOf(place.code);
  const step = (by: number) => { const to = order[(at + by + order.length) % order.length]!; tweak({ to }); };
  return (
    <Card label={place.label} list={page.from.map((f) => f.label).join(" and ")} what="place" save={__SAVED__ && words.trips.length === 1 ? saves(words.trips[0]!.from, place) : undefined} onClose={shut} {...(order.length > 1 && { at: `${at + 1} of ${order.length}`, onPrevious: () => step(-1), onNext: () => step(1) })}>
      <h2 tabIndex={-1}>{place.label}</h2>
      <p class="who">{rowWords(know, place, page.from, view, unit).tag}, {place.airports[0]!.airport.country}</p>
      {words.weather && <dl class="typical"><dt>{words.weather.title}</dt><dd><span>Afternoon high</span> <b>{words.weather.high}</b></dd><dd><span>Rain and snow in the month</span> <b>{words.weather.rain}</b></dd></dl>}
      {words.apart && <div class="note" role="note"><WarnIcon /><p>{words.apart}</p></div>}
      {words.trips.map(({ from, ways }) => (
        <section key={from.code}>
          <h3 class="saves">Nonstop from {from.label}{__SAVED__ && words.trips.length > 1 && <Heart item={saves(from, place)} />}</h3>
          {ways.map((way) => <div key={way.key}>{(ways.length > 1 || from.airports.length > 1 || place.airports.length > 1) && <p class="sub pair">{way.name}</p>}{way.legs.map(({ leg, name, sub, right }) => <p class="leg-line" key={leg.airline.code}><b>{name}</b><span>{right}</span><span class="sub">{sub}</span></p>)}</div>)}
          <button type="button" class="text" onClick={() => goFlights({ ...NO_FLIGHTS, from: from.code, to: place.code })}>See this route in Flights</button>
        </section>
      ))}
      {words.hotels.map((h) => (
        <section class="hotels" key={h.code}>
          <h3>Hotels near {words.hotels.length > 1 ? h.code : h.label}</h3>
          <div>{h.chains.map((c) => <button type="button" key={c.id} aria-label={`${c.name}, ${count(c.n, "hotel")}`} onClick={() => visitHotels(h.area, c.id)}><Swatch chain={c.id} />{shortChain(c.id)} <span>{c.n.toLocaleString("en-US")}</span></button>)}</div>
          <p class="fine">Within 40 miles of the airport.</p>
        </section>
      ))}
    </Card>
  );
}

// --- The screen ---

const Foot = ({ net }: { net: Net }) => <><p>Flights tracked {span(net.from, net.to)}{holiday(net) ? ", a holiday week, so other weeks may differ" : ""}. Counts are approximate, and times are in the air, not gate to gate.</p><FootNote /></>;

function Found({ know, page }: { know: Know; page: ExplorePage }) {
  const { view, menu } = getExplore();
  const { phone } = getState();
  const open = page.shown.find((p) => p.code === view.to);
  useEffect(() => { document.title = `${open ? `${open.label} · ` : ""}${page.tab} · Pinpoints`; }, [page.tab, open]);
  const before = useRef("");
  useEffect(() => { rowOf(view.to || before.current)?.scrollIntoView({ block: "nearest" }); before.current = view.to; }, [view.to]);
  return (
    <>
      <Results look={look(`Map of where you can go. ${page.tab}`, !!view.month && know.climate.there)} said={page.from.map((f) => (page.from.length > 1 ? f.label : spotWords(f))).join(" and ")} title={page.title} sub={page.sub} onHome={goStart}
        about={page.from.map((f) => f.code).join()}
        beside={page.from.length < MOST_PLACES && <button type="button" class="second" aria-label={phone ? "2nd city, add" : "Add 2nd city"} onClick={() => openSearch(true)}><PlusIcon />{phone ? "2nd" : "Add 2nd city"}</button>}
        above={<Origins from={page.from} />} chips={<Asked know={know} page={page} />} foot={<Foot net={know.net} />}
        card={open && <PlaceCard know={know} page={page} place={open} />}>
        <List know={know} page={page} />
      </Results>
      {menu && <ExploreMenu key={menu} know={know} page={page} />}
    </>
  );
}

export function Explore() {
  const { view } = getExplore();
  const know = known();
  const ready = typeof know === "string" ? null : know;
  const { net } = getFlights();
  useLayoutEffect(() => { if (ready) settle(ready.net); }, [ready?.net, view.from]);
  const gone = net instanceof Net && age(net.to) === "gone";
  const has = pro().pro;
  useEffect(watchAccess, []);
  const page = useMemo(() => (ready && !gone ? explorePage(ready, view, has) : null), [ready?.net, ready?.extra, ready?.climate, view, has]);
  const first = useMemo(() => { const at = !gone && ready && explorePage(ready, { ...view, ...plainView(view), from: ["SFO"] }, true); return at ? { ...at.scene, key: "start" } : null; }, [ready?.net, gone]);
  // In a look at Pro the matches stand out from the rest of the network.
  const picked = useMemo(() => { const open = page?.shown.find((p) => p.code === view.to); return (open ? [open] : page?.preview ? page.shown : []).flatMap((p) => p.airports.map((a) => a.airport.code)); }, [page]);
  useLines({
    scene: page?.scene ?? first, ground: "night", look: LINES, picked, move: !!page,
    onPick: (code) => { const place = page?.shown.find((p) => p.airports.some((a) => a.airport.code === code)); if (place) go({ to: place.code }); },
    onHover: (code) => {
      for (const row of document.querySelectorAll(".list .row.hot")) row.classList.remove("hot");
      const place = code && page?.shown.find((p) => p.airports.some((a) => a.airport.code === code));
      if (place) rowOf(place.code)?.classList.add("hot");
    },
  });
  useEffect(() => { if (!page) document.title = "Explore · Pinpoints"; }, [!page]);
  if (page) return <Found know={ready!} page={page} />;
  if (gone) return <ExploreStart net={null}><div class="say" role="status"><p><b>Flights are out of date.</b> The last ones we have are from {span(net.from, net.to)}, too long ago to go by. Hotels are still up to date.</p></div></ExploreStart>;
  if (know === "failed") return <ExploreStart net={null}><div class="say" role="status"><p>We couldn't load the flights. Check your connection and try again.</p><button type="button" class="quiet" onClick={retry}>Try again</button></div></ExploreStart>;
  if (view.from.length && !ready) return <ExploreStart net={null}><p class="say" role="status">Loading flights…</p></ExploreStart>;
  return <ExploreStart net={ready?.net ?? null} lost={view.from.length ? `We don't know an airport with the code ${view.from[0]}.` : ""} />;
}
