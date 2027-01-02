// Explore: everywhere nonstop from one place or two, by hotel program, time in the air, alliance and typical weather.
import type { ChainId } from "../../../shared/chains.ts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { FootNote } from "../about.tsx";
import type { Place } from "../flights/explore.ts";
import { Net, type Spot } from "../flights/net.ts";
import { HOTEL } from "../flights/page.ts";
import { getFlights, go as goFlights } from "../flights/store.ts";
import { START as NO_FLIGHTS } from "../flights/view.ts";
import { age, count, gap, holiday, span } from "../flights/words.ts";
import { CalendarIcon, CloseIcon, DownIcon, NextIcon, PlusIcon, RouteIcon, SlidersIcon, SunIcon, WarnIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { Card, Chips, leads, Results, Start, useWayBack } from "../shell/shell.tsx";
import { useSize, type MapLook } from "../shell/frame.tsx";
import { hoverPlace, useLines } from "../side/onmap.tsx";
import { flightItem } from "../saved.ts";
import { Heart } from "../saved/heart.tsx";
import { getState, openSearch, set, switchTo, visitHotels } from "../store.ts";
import { ExploreMenu } from "./menu.tsx";
import { anyOf, cardOf, explorePage, MONTHS, ofChain, plainView, rowWords, spotWords, took, type AirportWords, type CardWords, type ExplorePage, type Know } from "./page.ts";
import { getExplore, go, goFree, goStart, asLeft, letGo, canOffer, checkAccess, known, leaveToPay, needClimate, pro, retry, setExplore, settle, tweak, watchAccess, type ExploreState } from "./store.ts";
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

/** `also` is for the phone's list of filters, when its window has become a wide one. */
const Drop = ({ menu, also = false, text, on = false, icon, end = true }: { menu: ExploreState["menu"]; also?: boolean; text: string; on?: boolean; icon?: preact.ComponentChildren; end?: boolean }) => (
  <button type="button" class={on ? "opens on" : "opens"} aria-haspopup="dialog" aria-expanded={also || getExplore().menu === menu} onClick={() => setExplore({ menu })}>{icon}<span>{text}</span>{end && <DownIcon />}</button>
);

function Asked({ know, page }: { know: Know; page: ExplorePage }) {
  const { view, menu } = getExplore();
  const others = Number(!!view.airline) + Number(!!view.alliance && know.extra.alliances);
  return (
    <Chips label="Filters">
      <Drop menu="chain" text={view.chains.length ? anyOf(view) : "Any hotel program"} on={view.chains.length > 0} />
      {know.extra.times && <Drop menu="time" text={view.most ? `${took(view.most)} or less` : "Any flight time"} on={!!view.most} />}
      {know.climate.there && <Drop menu="month" icon={<CalendarIcon />} text={view.month ? `${MONTHS[view.month - 1]}${[view.warm && ", warm", view.dry && ", dry"].filter(Boolean).join("")}` : "Any month"} on={!!view.month} />}
      <Drop menu="more" also={menu === "all"} icon={<SlidersIcon />} end={false} text={others ? `More filters (${others})` : "More filters"} on={others > 0} />
      {(view.chains.length > 0 || !!view.most || !!view.month || others > 0) && <button type="button" class="text" onClick={() => go(plainView(view))}>Clear</button>}
    </Chips>
  );
}

/** On a phone one button for all of them. What they say is under the title. */
const Filters = ({ page }: { page: ExplorePage }) => (
  <button type="button" class={page.on ? "filters on" : "filters"} aria-haspopup="dialog" aria-expanded={!!getExplore().menu} onClick={() => setExplore({ menu: "all" })}><SlidersIcon /><span>Filters{page.on > 0 && ` · ${page.on}`}</span></button>
);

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

// Not for a finger: what it tapped last would stay lit.
const lights = (id: string) => ({ onPointerEnter: (event: PointerEvent) => { if (event.pointerType === "mouse") hoverPlace(id); }, onPointerLeave: () => hoverPlace(""), onFocus: (event: { currentTarget: HTMLElement }) => { if (event.currentTarget.matches(":focus-visible")) hoverPlace(id); }, onBlur: () => hoverPlace("") });
const rowOf = (code: string) => document.querySelector<HTMLElement>(`.list [data-place="${CSS.escape(code)}"]`);

/** How often, as it is drawn and as it is read out. */
const Often = ({ text }: { text: string }) => <><span aria-hidden="true">{text}</span><span class="unseen">{text.replace(/^≈(.*)\/wk$/, "about $1 a week")}</span></>;

function Row({ know, page, place, on }: { know: Know; page: ExplorePage; place: Place; on: boolean }) {
  const { view, unit } = getExplore();
  const { name, tag, sub, right } = rowWords(know, place, page.from, view, unit);
  return (
    <button type="button" class={on ? "row on" : "row"} data-place={place.code} aria-current={on || undefined} onClick={() => go({ to: place.code })} {...lights(place.airports[0]!.airport.code)}>
      <span class="two"><b>{name} <i>{tag}</i></b><span class="sub">{sub}</span></span>
      <span class="right"><b><Often text={right} /></b></span>
    </button>
  );
}
/** The place that was open, over a phone's list, where its own row may be out of sight. */
function Last({ know, page, place }: { know: Know; page: ExplorePage; place: Place }) {
  const { view, unit } = getExplore();
  const { name, tag, sub, right } = rowWords(know, place, page.from, view, unit, true);
  return (
    <button type="button" class="row on last" onClick={() => go({ to: place.code })}>
      <span class="two"><b>{name} <i>{tag}</i></b><span class="sub">{sub}</span></span>
      <span class="right"><b><Often text={right} /></b><span class="sub">Selected</span></span>
    </button>
  );
}

const PART = { programs: "several hotel programs at once", places: "a second city", alliance: "alliances", time: "flight time", weather: "warm and dry" };
/** A screen reader says only what changes in a status that is already there. */
function Uncharged() {
  const [told, setTold] = useState(false);
  useEffect(() => setTold(true), []);
  return <p role="status">{told && <b>You haven't been charged.</b>}</p>;
}

let refocused = false;
/** What Pro would show, by its real count, and the way back to what is free. It never starts a payment. */
function Preview({ page }: { page: ExplorePage }) {
  const { view } = getExplore();
  const { sure } = pro();
  // Someone whose Pro has just ended may have renewed it, so they are offered it only once that is known.
  const offered = useRef(false);
  const failed = useRef(false);
  if (sure !== "asking") { offered.current = sure === "yes"; failed.current = sure === "no"; }
  const needs = `${page.more > 0 || !page.all.length ? "" : "These are all of the matches. "}Part of Pro: ${new Intl.ListFormat("en-US").format(page.parts.map((part) => PART[part]))}.`;
  const { keeps, removes, n } = page.free!;
  const offer = useRef<HTMLAnchorElement>(null);
  // It has the focus again for someone who turned back from paying, once it is known that it can be offered.
  useLayoutEffect(() => {
    const left = asLeft();
    if (!left || refocused || !offer.current) return;
    refocused = true;
    const at = document.activeElement;
    if (at && at !== document.body && !at.matches(".title h1")) return;
    offer.current.focus({ preventScroll: true });
    offer.current.closest(".list")?.scrollTo(0, left.top);
  });
  return (
    <section class={page.more > 0 ? "preview more" : "preview"} aria-label="Pinpoints Pro">
      {!failed.current && <p>{page.more > 0 && <b>{page.more.toLocaleString("en-US")} more {page.more === 1 ? "match" : "matches"}. </b>}{needs}</p>}
      <div class="pay">
        {asLeft()?.uncharged && <Uncharged />}
        {failed.current ? <><p><b>We couldn't check whether you have Pro.</b> Check again before you buy anything.</p><Asks class="solid" busy={sure === "asking"} does={checkAccess} now="Checking…">Check access again</Asks></> : !offered.current ? <p class="sub">Checking whether you have Pro…</p>
          // It stays in its place while that is asked, or the press that brought someone back to the page would be lost.
          : page.more > 0 && <a class="solid" ref={offer} href={`/account${writeExplore(view)}`} aria-disabled={sure === "asking" || undefined} onClick={async (event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            const { href } = event.currentTarget;
            const list = event.currentTarget.closest(".list");
            // Not for someone who meanwhile looks at something else.
            if (sure === "yes" || ((await canOffer()) && getExplore().view === view)) leaveToPay(href, list?.scrollTop ?? 0);
          }}>{sure === "asking" ? "Checking whether you have Pro…" : `Unlock all ${page.all.length.toLocaleString("en-US")} matches with Pro`}</a>}
        <div class="free"><p class="sub">Keeps {keeps}. Removes {removes}.</p><button type="button" class="text" onClick={goFree}>Return to Free Atlas ({n.toLocaleString("en-US")})</button></div>
      </div>
      {failed.current && __SAVED__ && <button type="button" class="quiet" onClick={() => switchTo("saved")}>View saved places</button>}
    </section>
  );
}

/** When it worked it goes, and the focus with it, so that moves to the title. */
function Asks({ class: name = "text", busy, does, now, children }: { class?: string; busy: boolean; does: () => void; now: string; children: string }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const own = button.current;
    return () => { if (own && own === document.activeElement) document.querySelector<HTMLElement>(".title h1")?.focus({ preventScroll: true }); };
  }, []);
  return <button type="button" class={name} ref={button} aria-disabled={busy || undefined} onClick={() => { if (!busy) does(); }}>{busy ? now : children}</button>;
}
const Again = () => <Asks busy={getExplore().again} does={retry} now="Trying again…">Try again</Asks>;

/** What is never counted as fitting. */
const mayFit = ({ all, untimed, unknown }: ExplorePage) => {
  const more = (n: number) => (all.length ? `${n.toLocaleString("en-US")} more` : count(n, "place"));
  return [untimed && `${more(untimed)} ${untimed === 1 ? "has an unknown flight time" : "have unknown flight times"}.`, unknown && `${more(unknown)} ${unknown === 1 ? "has" : "have"} unknown weather.`].filter(Boolean).join(" ");
};

const IGNORED = { alliance: "airline alliance", most: "flight time", weather: "weather" };
function Notes({ know, page }: { know: Know; page: ExplorePage }) {
  const { net } = know;
  const { view } = getExplore();
  const missing = gap(page.from.flatMap((f) => f.airports));
  const may = mayFit(page);
  return (
    <>
      {age(net.to) === "old" && <div class="note" role="note"><WarnIcon /><p><b>These flights are from {span(net.from, net.to)}.</b> The weekly update hasn't come through since.</p></div>}
      {missing && <div class="note" role="note"><WarnIcon /><p><b>{missing.title}</b> {missing.text}</p></div>}
      {page.ignored.length > 0 && <div class="note" role="note"><WarnIcon /><p><b>Not filtered by {new Intl.ListFormat("en-US", { type: "disjunction" }).format(page.ignored.map((i) => IGNORED[i]))}.</b> That isn't available right now. <Again /></p></div>}
      {!!view.month && know.climate.there && <p class="typical"><SunIcon /><span><b>Typical {MONTHS[view.month - 1]} weather</b><span class="sub">Averages of {know.climate.years?.join("–")}, not a forecast. <a href="https://meteostat.net/">Meteostat</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)</span></span></p>}
      {may && !getState().phone && <p class="sub may">{may}</p>}
    </>
  );
}

function List({ know, page }: { know: Know; page: ExplorePage }) {
  const { view, last } = getExplore();
  return (
    <>
      <Notes know={know} page={page} />
      {!page.all.length && (
        <div class="empty">
          <p role="status">{page.filtered ? "No nonstop routes match every active filter. Try changing one thing. Your other choices will stay." : "Either no airline flies from here regularly now, or nobody nearby was tracking planes."}</p>
          <div>{page.loosen.filter((l) => l.n).slice(0, 4).map((l, i) => <button type="button" key={l.text} class={i ? "quiet" : "solid"} onClick={() => go(l.view)}>{l.text} ({l.n.toLocaleString("en-US")})</button>)}
            {page.filtered && !page.preview && writeExplore(plainView(view)) !== writeExplore({ ...view, to: "" }) && <button type="button" class="quiet" onClick={() => go(plainView(view))}>Clear all filters</button>}</div>
        </div>
      )}
      {page.shown.map((place) => <Row key={place.code} know={know} page={page} place={place} on={place.code === (view.to || last)} />)}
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

const when = (net: Net) => `${span(net.from, net.to)}${holiday(net) ? " · Holiday week" : ""}`;
/** The route there, as "View flights" opens it. */
const flightsTo = (from: Spot, place: Place, near: ChainId[]) => ({ ...NO_FLIGHTS, from: from.code, to: place.code, ...(near.length && { near }) });
const saves = (from: Spot, place: Place, near: ChainId[]) => flightItem(flightsTo(from, place, near), `${from.label} to ${place.label}`);

const Carriers = ({ airport }: { airport: AirportWords }) => <>{airport.ways.map((way) => (
  <div class="carriers" key={way.key}>
    {way.from && <p class="sub">{way.from}</p>}
    {way.legs.map((leg) => <p key={leg.leg.airline.code}><b>{leg.name}</b><span>{leg.time}{leg.often && <> · <Often text={leg.often} /></>}</span></p>)}
  </div>
))}</>;
/** For two people the times by airport come first, and who flies there when it is asked for. */
function Airlines({ airport }: { airport: AirportWords }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class={open ? "text show open" : "text show"} aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} airlines to ${airport.code}`} onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"} airlines<DownIcon /></button>
      {open && <Carriers airport={airport} />}
    </>
  );
}
function Split({ ways, text }: NonNullable<CardWords["split"]>) {
  const [open, setOpen] = useState(false);
  return (
    <div class="split">
      <button type="button" class="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>Compare separate arrivals<DownIcon /></button>
      {open && <div class="note" role="note"><WarnIcon /><div><b>Different airports</b><ul>{ways.map((way) => <li key={way.legs.join()}>{way.legs.map((leg) => <span key={leg}>{leg}</span>)}<span>{way.apart}</span></li>)}</ul><p>{text}</p></div></div>}
    </div>
  );
}

function PlaceCard({ know, page, place }: { know: Know; page: ExplorePage; place: Place }) {
  const { view, unit } = getExplore();
  const { sub, apart, airports, weather, meet, split } = cardOf(know, place, page.from, view, unit);
  const order = page.shown.map((p) => p.code);
  const at = order.indexOf(place.code);
  const step = (by: number) => { const to = order[(at + by + order.length) % order.length]!; tweak({ to }); };
  const one = page.from.length === 1;
  const title = useWayBack();
  return (
    <Card label={place.label} list={page.from.map((f) => f.label).join(" and ")} results={count(order.length, page.more ? "example" : "result")} what="place" save={__SAVED__ && one ? saves(page.from[0]!, place, view.chains) : undefined} onClose={shut} {...(order.length > 1 && { at: `${at + 1} of ${order.length}`, onPrevious: () => step(-1), onNext: () => step(1) })}>
      <div class="named"><h2 tabIndex={-1} ref={title}>{place.label}</h2>{airports.length > 1 && <b>{airports.length} airports</b>}</div>
      <p class="who">{sub}</p>
      <p class="seen">Air time · Flights seen {span(know.net.from, know.net.to)}</p>
      {meet && (
        <>
          <div class="meet">
            <table>
              <thead><tr><th scope="col">Arrive at</th>{meet.heads.map((head) => <th scope="col" key={head}>{head}</th>)}</tr></thead>
              <tbody>{meet.rows.map((row) => <tr key={row.code}><th scope="row">{row.code}</th>{row.times.map((time, i) => <td key={meet.heads[i]} class={/\d/.test(time) ? undefined : "none"}>{time}</td>)}</tr>)}</tbody>
            </table>
            <p class="sub">{meet.fine}</p>
          </div>
        </>
      )}
      {split && <Split key={place.code} {...split} />}
      {weather && <dl class="typical"><dt>{weather.title}</dt><dd><span>Afternoon high</span> <b>{weather.high}</b></dd><dd><span>Rain and snow in the month</span> <b>{weather.rain}</b></dd></dl>}
      {apart && <div class="note" role="note"><WarnIcon /><p>{apart}</p></div>}
      <div class="airports">
        {airports.map((a) => (
          <section key={a.code} aria-label={`${a.name}, ${a.code}`}>
            <h3><span>{a.name}</span><span>{a.code}</span></h3>
            {meet ? <Airlines key={place.code} airport={a} /> : <Carriers airport={a} />}
            <div class="near">
              <p class="sub">{a.chains.length ? `Hotels within ${HOTEL} miles` : `No ${view.chains.length ? `${anyOf(view)} hotels` : "hotels"} within ${HOTEL} miles`}</p>
              {a.chains.length > 0 && <div>{a.chains.map((c) => <button type="button" key={c.id} aria-label={`${ofChain(c.n, c.id)}, hotels within ${HOTEL} miles of ${a.code}`} {...leads(`${a.code} ${c.id}`, () => visitHotels(a.area, c.id, "explore"))}><Swatch chain={c.id} />{ofChain(c.n, c.id)}</button>)}</div>}
            </div>
          </section>
        ))}
      </div>
      <div class="flights">{page.from.map((from) => (
        <div key={from.code}>
          <button type="button" class="solid" {...leads(`flights ${from.code}`, () => goFlights(flightsTo(from, place, view.chains), "explore"))}>View flights{!one && ` from ${from.label}`}<NextIcon /></button>
          {__SAVED__ && !one && <Heart item={saves(from, place, view.chains)} />}
        </div>
      ))}</div>
      <p class="source">{when(know.net)}. Counts are approximate. Times are in the air. <button type="button" onClick={() => set({ about: true })}>Sources and limits</button></p>
    </Card>
  );
}

// --- The screen ---

const Foot = ({ net }: { net: Net }) => <><p>Flights tracked {span(net.from, net.to)}{holiday(net) ? ", a holiday week, so other weeks may differ" : ""}. Counts are approximate, and times are in the air, not gate to gate.</p><FootNote /></>;

/** Explore is as it was before someone left to pay. */
let restored = false;
function Found({ know, page, picked }: { know: Know; page: ExplorePage; picked: Place | undefined }) {
  const { view, menu, whole, resets } = getExplore();
  const { phone } = getState();
  const { width, height } = useSize();
  const roomy = phone ? width >= 600 : width >= 1100;
  const open = view.to ? picked : undefined;
  useEffect(() => { document.title = `${open ? `${open.label} · ` : ""}${page.tab} · Pinpoints`; }, [page.tab, open]);
  const before = useRef("");
  useEffect(() => {
    const row = rowOf(view.to || before.current);
    row?.scrollIntoView({ block: "nearest" });
    // The browser's own Back shuts a place too, and then nothing has the focus.
    if (!view.to && before.current && (!document.activeElement || document.activeElement === document.body)) row?.focus({ preventScroll: true });
    before.current = view.to;
  }, [view.to]);
  useLayoutEffect(() => {
    const left = asLeft();
    if (!left || restored) return;
    // A change of the state draws all of this again at once, and so comes by here a second time.
    restored = true;
    if (phone) set({ sheet: left.sheet });
    document.querySelector(".list")?.scrollTo(0, left.top);
    if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLElement>(".title h1")?.focus({ preventScroll: true });
  }, []);
  /** With a place open it can be pressed again. From the list it lets go of the place, and the focus goes to its row. */
  const all = () => {
    if (open) return setExplore({ whole: !whole });
    setExplore({ last: "" });
    const row = rowOf(picked!.code);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  };
  // The search already says where from, so a phone has room for the filters. Nothing says twice what two people have in common.
  const may = mayFit(page);
  return (
    <>
      <Results look={look(`Map of where you can go. ${page.tab}`, !!view.month && know.climate.there)} said={page.from.map((f) => (page.from.length > 1 ? f.label : spotWords(f))).join(" and ")} title={page.title} sub={phone && page.from.length === 1 && page.asked ? page.asked : page.sub} onHome={goStart}
        about={`${page.from.map((f) => f.code).join()} ${resets}`}
        beside={page.from.length < MOST_PLACES && <button type="button" class="second" aria-label={roomy ? "Add 2nd city" : "2nd city, add"} onClick={() => openSearch(true)}><PlusIcon />{roomy ? "Add 2nd city" : "2nd"}</button>}
        above={<Origins from={page.from} />} action={phone && <Filters page={page} />} chips={phone ? <>{may && <p class="sub may">{may}</p>}{/* With two cities a low phone has no room for it over the list, where the place is marked too. */}{picked && !open && (height >= 740 || page.from.length === 1) && <Last know={know} page={page} place={picked} />}</> : <Asked know={know} page={page} />} foot={<Foot net={know.net} />}
        over={picked && <button type="button" class="whole" aria-pressed={open ? whole : undefined} onClick={all}><RouteIcon />All routes</button>}
        card={open && <PlaceCard know={know} page={page} place={open} />}>
        <List know={know} page={page} />
      </Results>
      {menu && <ExploreMenu key={menu} know={know} page={page} />}
    </>
  );
}

export function Explore() {
  const { view, last, whole } = getExplore();
  const know = known();
  const ready = typeof know === "string" ? null : know;
  const { net } = getFlights();
  useLayoutEffect(() => { if (ready) settle(ready.net); }, [ready?.net, view.from]);
  const gone = net instanceof Net && age(net.to) === "gone";
  const has = pro().pro;
  useEffect(watchAccess, []);
  // Not when the page itself goes, as on the way to paying.
  useEffect(() => letGo, []);
  useEffect(needClimate, []);
  const page = useMemo(() => (ready && !gone ? explorePage(ready, view, has) : null), [ready?.net, ready?.extra, ready?.climate, view, has]);
  const first = useMemo(() => { const at = !gone && ready && explorePage(ready, { ...view, ...plainView(view), from: ["SFO"] }, true); return at ? { ...at.scene, key: "start" } : null; }, [ready?.net, gone]);
  // In a look at Pro the matches stand out from the rest of the network.
  const at = page?.shown.find((p) => p.code === (view.to || last));
  const picked = useMemo(() => (at ? [at] : page?.preview ? page.shown : []).flatMap((p) => p.airports.map((a) => a.airport.code)), [page, at]);
  // A filter that takes the place away lets go of it for good.
  useEffect(() => { if (page && last && !at) setExplore({ last: "" }); }, [page, last, at]);
  const focus = useMemo(() => at && { all: whole, ends: [...page!.from.map((f) => ({ name: f.airports.length > 1 ? f.label : f.code, ids: f.airports.map((a) => a.code) })), { name: at.label, ids: picked }] }, [page, at, whole, picked]);
  const from = asLeft()?.map;
  useLines({
    scene: page?.scene ?? first, ground: "night", look: from ? { ...LINES, from } : LINES, picked, focus, move: !!page,
    onPick: (code) => { const place = page?.shown.find((p) => p.airports.some((a) => a.airport.code === code)); if (place) go({ to: place.code }); },
    onHover: (code) => {
      for (const row of document.querySelectorAll(".list .row.hot")) row.classList.remove("hot");
      const place = code && page?.shown.find((p) => p.airports.some((a) => a.airport.code === code));
      if (place) rowOf(place.code)?.classList.add("hot");
    },
  });
  useEffect(() => { if (!page) document.title = "Explore · Pinpoints"; }, [!page]);
  if (page) return <Found know={ready!} page={page} picked={at} />;
  if (gone) return <ExploreStart net={null}><div class="say" role="status"><p><b>Flights are out of date.</b> The last ones we have are from {span(net.from, net.to)}, too long ago to go by. Hotels are still up to date.</p></div></ExploreStart>;
  if (know === "failed") return <ExploreStart net={null}><div class="say" role="status"><p>We couldn't load the flights. Check your connection and try again.</p><button type="button" class="quiet" onClick={retry}>Try again</button></div></ExploreStart>;
  if (view.from.length && !ready) return <ExploreStart net={null}><p class="say" role="status">Loading flights…</p></ExploreStart>;
  return <ExploreStart net={ready?.net ?? null} lost={view.from.length ? `We don't know an airport with the code ${view.from[0]}.` : ""} />;
}
