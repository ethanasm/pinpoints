// The Hotels side with a place on show: its hotels by program, the one that is open, and the pins.
import { memo } from "preact/compat";
import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { chainColor, type ChainId } from "../../shared/chains.ts";
import { km, type Ring } from "../../shared/geo.ts";
import type { Hotel } from "./data.ts";
import { brandChoices, byChain, chainChoices, chainName, isFiltered, noneOf, shortChain, toggleBrand, toggleChain } from "./filter.ts";
import { GooglePanel, HAS_GOOGLE, photosOpen } from "./google.tsx";
import { BackIcon, CloseIcon, NextIcon, PinIcon, PlusIcon } from "./icons.tsx";
import { Logo, Swatch } from "./logo.tsx";
import { hoverPin, useHotelPins } from "./mapview.tsx";
import { brandName, Menu } from "./menu.tsx";
import { Card, Chip, Chips, Results as Screen } from "./shell/shell.tsx";
import { backToPlace, clearFilters, closeCard, countIn, dropPlace, followMap, getState, goHome, loadHotels, openGroup, openHotel, openSearch, placeHotels, placeOf, selected, set, setFilters, shownHotels, showPlace } from "./store.ts";
import { hotelItem, placeItem } from "./saved.ts";
import { airportName, brandAndChain, confirmed, directions, googleMaps, hotels, inside, miles, missingBrand, nearest, website } from "./text.ts";

declare const __NEXT__: boolean;
declare const __SAVED__: boolean;

/** Rows drawn for each chain before "Show more". France has thousands, which would stall a phone. */
const PAGE = 60;
const NONE: Hotel[] = [];
/** Brands shown under a program before "All brands". */
const BRANDS = 4;
/** The least height of a window with room for Google's photo over the hotel's name. In the new look the search and the tabs are over it too. */
const TALL = __NEXT__ ? 860 : 700;

const lights = (hotel: Hotel) => ({ onPointerEnter: ({ pointerType }: PointerEvent) => { if (pointerType === "mouse") hoverPin(hotel); }, onPointerLeave: () => hoverPin(undefined), onFocus: (event: { currentTarget: HTMLElement }) => { if (event.currentTarget.matches(":focus-visible")) hoverPin(hotel); }, onBlur: () => hoverPin(undefined) });

const Row = ({ hotel, on }: { hotel: Hotel; on: boolean }) => (
  <button type="button" class={on ? "row on" : "row"} data-hotel={hotel.id} aria-current={on || undefined} onClick={() => openHotel(hotel)} {...lights(hotel)}>
    <Swatch chain={hotel.chain} />
    <span class="two"><b>{hotel.name}</b><span class="sub">{[missingBrand(hotel), hotel.area.split(", ")[0]].filter(Boolean).join(", ")}</span></span>
    <span class="go"><NextIcon /></span>
  </button>
);

const Group = memo(({ chain, list, picked }: { chain: ChainId; list: Hotel[]; picked: string }) => {
  const [limit, setLimit] = useState(PAGE);
  const rows = list.slice(0, limit);
  const far = picked && list.findIndex((h) => h.id === picked) >= limit ? list.find((h) => h.id === picked) : undefined;
  return (
    <section>
      <h2 class="group"><span><Logo chain={chain} />{chainName(chain)}</span><span>{list.length.toLocaleString("en-US")}</span></h2>
      {rows.map((h) => <Row key={h.id} hotel={h} on={h.id === picked} />)}
      {list.length > limit && <button type="button" class="text more" onClick={() => setLimit(limit + 200)}>Show {Math.min(200, list.length - limit)} more {chainName(chain)}</button>}
      {far && <Row key={far.id} hotel={far} on />}
    </section>
  );
});

const HotelList = memo(({ shown, picked }: { shown: Hotel[]; picked: string }) => {
  const groups = useMemo(() => byChain(shown), [shown]);
  return <>{groups.map((g) => <Group key={g.chain} chain={g.chain} list={g.hotels} picked={g.hotels.some((h) => h.id === picked) ? picked : ""} />)}</>;
});

/** The airport whose hotels are on show. Not once the list has followed the map away from it. */
function airportOn(): Ring | undefined {
  const { active, followed } = getState();
  const ring = __NEXT__ && !followed ? placeOf(active)?.ring : undefined;
  return ring?.code ? ring : undefined;
}
/** The hotels near an airport, however many programs there are, the nearest first. */
const NearAirport = memo(({ list, airport, picked }: { list: Hotel[]; airport: Ring; picked: string }) => {
  const [limit, setLimit] = useState(PAGE);
  const all = useMemo(() => nearest(list, airport), [list, airport.code]);
  const at = picked ? all.findIndex((h) => h.id === picked) : -1;
  const row = (h: Hotel) => (
    <button type="button" key={h.id} class={h.id === picked ? "row on" : "row"} data-hotel={h.id} aria-current={h.id === picked || undefined} onClick={() => openHotel(h)} {...lights(h)}>
      <Swatch chain={h.chain} />
      <span class="two"><b>{h.name}</b><span class="sub">{[missingBrand(h), h.street || h.area.split(", ")[0]].filter(Boolean).join(", ")}</span></span>
      <span class="far">{h.approx && "about "}{miles(h, airport)}</span>
    </button>
  );
  return (
    <section>
      <h2 class="group"><span>Nearest first</span><span>Distance from {airport.code}</span></h2>
      {all.slice(0, limit).map(row)}
      {all.length > limit && <button type="button" class="text more" onClick={() => setLimit(limit + 200)}>Show {Math.min(200, all.length - limit)} more hotels</button>}
      {at >= limit && row(all[at]!)}
    </section>
  );
});

/** The programs here, each a tap to show it alone or with others. */
function Programs({ all }: { all: Hotel[] }) {
  const { filters, menu } = getState();
  const chains = chainChoices(all, filters).filter((c) => c.count || c.on);
  const one = filters.chains.size === 1 || filters.brands.size > 0;
  const brands = one ? brandChoices(all, filters).flatMap((g) => g.choices) : [];
  const few = [...brands].sort((a, b) => Number(b.on) - Number(a.on) || b.count - a.count).slice(0, BRANDS);
  return (
    <>
      <Chips label="Programs">{chains.map((c) => <Chip key={c.key} name={shortChain(c.key as ChainId)} count={c.count} color={chainColor(c.key as ChainId)} on={c.on} onClick={() => setFilters(toggleChain(filters, c.key as ChainId))} />)}</Chips>
      {brands.length > 1 && (
        <Chips label="Brands" small>
          {few.map((b) => <Chip key={b.key} name={b.name} count={b.count} on={b.on} onClick={() => setFilters(toggleBrand(filters, b.key))} />)}
          {brands.length > few.length && <button type="button" aria-haspopup="dialog" aria-expanded={menu === "brand"} onClick={() => set({ menu: "brand" })}>All {brands.length} brands</button>}
        </Chips>
      )}
    </>
  );
}

/** Nothing matched: say so, and offer every way out. */
function Empty({ whole }: { whole: number }) {
  const { filters, places, active } = getState();
  const name = placeOf(active)?.name ?? "";
  const picked = filters.brands.size ? [...filters.brands].map(brandName) : [...filters.chains].map(chainName);
  const elsewhere = places.filter((id) => id !== active && countIn(id));
  // Only a part of the map can have none at all: one that was searched, or an airport whose hotels have closed.
  if (!whole) return <div class="empty"><p role="status">None of the ten chains has a hotel in {inside(name)}. Move the map to look elsewhere.</p></div>;
  return (
    <div class="empty">
      <p role="status">{picked.length === 1 ? `${noneOf(picked[0]!)} in ${inside(name)}.` : `None of the ${filters.brands.size ? "brands" : "chains"} you picked are in ${inside(name)}.`}</p>
      <div>
        {elsewhere.map((id) => <button type="button" class="quiet" key={id} onClick={() => showPlace(id)}>See {countIn(id)} in {inside(placeOf(id)!.name)}</button>)}
        <button type="button" class="solid" onClick={clearFilters}>Show all {hotels(whole)}</button>
      </div>
    </div>
  );
}

/** Shuts the card and puts the focus back on the hotel's row, or on the title if it has none. */
function leaveCard(): void {
  const { hotel } = getState();
  closeCard();
  const row = hotel && document.querySelector<HTMLElement>(`[data-hotel="${CSS.escape(hotel)}"]`);
  (row || document.querySelector<HTMLElement>(".title h1"))?.focus({ preventScroll: true });
  // With one panel the list was hidden, and couldn't follow from one hotel to the next.
  if (__NEXT__ && row) row.scrollIntoView({ block: "nearest" });
}

function HotelCard({ hotel }: { hotel: Hotel }) {
  const { back, phone, active, followed } = getState();
  /** The hotel that Google showed nothing for, or not yet. Its panel has a link to Google Maps, so the card's own is only for then. */
  const [without, setWithout] = useState("");
  const all = placeHotels();
  const maps = !HAS_GOOGLE || without === hotel.id;
  // The photo leads where that leaves the name on show too. Decided once, because moving the panel would ask Google again.
  const [first] = useState(() => !phone && window.innerHeight >= TALL);
  // The key starts it afresh for each hotel.
  const photo = HAS_GOOGLE && <GooglePanel key={hotel.id} hotel={hotel} others={Array.isArray(all) ? all : NONE} onAnswer={(shown) => setWithout(shown ? "" : hotel.id)} />;
  const list = shownHotels();
  // In the order of the list, which is by program.
  const airport = airportOn();
  const order = useMemo(() => (airport ? nearest(list, airport) : byChain(list).flatMap((g) => g.hotels)), [list, airport?.code]);
  const at = order.indexOf(hotel);
  const step = (by: number) => openHotel(order[(at + by + order.length) % order.length]!);
  const near = useMemo(() => list.filter((h) => h !== hotel && km(h, hotel) < 40).sort((a, b) => km(a, hotel) - km(b, hotel)).slice(0, 3), [hotel, list]);
  return (
    <Card label={hotel.name} list={back ? undefined : followed || active.startsWith("@") ? "this area" : placeOf(active)?.name ?? "this area"} what="hotel" save={__SAVED__ ? hotelItem(hotel, airport && location.search) : undefined} onClose={leaveCard} escape={() => !photosOpen()} {...(order.length > 1 && at >= 0 && !back && { at: `${at + 1} of ${order.length}`, onPrevious: () => step(-1), onNext: () => step(1) })}
      back={back && <button type="button" class="text" onClick={() => openGroup(back)}><BackIcon />All {hotels(back.length)} here</button>}
      photo={first && photo}>
      <h2 tabIndex={-1}>{hotel.name}</h2>
      <p class="who"><Swatch chain={hotel.chain} />{brandAndChain(hotel)}{airport && ` · ${hotel.approx ? "about " : ""}${miles(hotel, airport)} from ${airport.code}`}</p>
      {__NEXT__ && <p class="where">{hotel.street && <>{hotel.street}<br /></>}{hotel.area}</p>}
      <div class="acts">
        {__NEXT__ && <a class="solid" href={directions(hotel)} target="_blank" rel="noopener noreferrer"><PinIcon />Directions</a>}
        {website(hotel) && <a class={__NEXT__ ? "quiet" : "solid"} href={website(hotel)} target="_blank" rel="noopener noreferrer" aria-label="Hotel website">Website</a>}
        {!__NEXT__ && maps && <a class="quiet" href={googleMaps(hotel)} target="_blank" rel="noopener noreferrer">Google Maps</a>}
      </div>
      {!first && photo}
      {airport && <div class="from-airport"><p><b>{airport.code} airport area</b><span class="sub">The distance is in a straight line. Check the way there before you travel.</span></p>
        <button type="button" class="row" onClick={leaveCard}><span class="two"><b>Other hotels near {airport.code}</b><span class="sub">Back to the same list</span></span><span class="go"><NextIcon /></span></button></div>}
      {!!near.length && <><h3>Closest to it</h3>{near.map((h) => <button type="button" class="row" key={h.id} onClick={() => openHotel(h)} {...lights(h)}><Swatch chain={h.chain} /><span class="two"><b>{h.name}</b></span><span class="sub">{distance(h, hotel)}</span></button>)}</>}
      <p class="fine facts">{!__NEXT__ && <>{[hotel.street, hotel.area].filter(Boolean).join(", ")}<br /></>}{confirmed(hotel)}{hotel.approx && " The pin is near the hotel, not on it."}{__NEXT__ && maps && <><br /><a href={googleMaps(hotel)} target="_blank" rel="noopener noreferrer">Google Maps</a></>}</p>
    </Card>
  );
}
/** "0.3 mi", or "next door". */
function distance(a: Hotel, b: Hotel): string {
  const miles = km(a, b) / 1.609;
  return miles < 0.1 ? "next door" : miles < 10 ? `${miles.toFixed(1)} mi` : `${Math.round(miles)} mi`;
}

const GroupCard = ({ group }: { group: Hotel[] }) => (
  <Card label="Hotels here" what="hotel" onClose={leaveCard}>
    <h2 tabIndex={-1}>{hotels(group.length)} around here</h2>
    {group.map((h) => <button type="button" class="row" key={h.id} onClick={() => openHotel(h, group)}><Swatch chain={h.chain} /><span class="two"><b>{h.name}</b><span class="sub">{brandAndChain(h)}</span></span></button>)}
  </Card>
);

function Places() {
  const { places, active, was, hotels: lists } = getState();
  if (places.length < 2) return null;
  return (
    <div class="places" role="group" aria-label="Your places">
      {places.map((id) => {
        // Its tab stays the place's while the list follows the map away from it, and leads back.
        const own = id === active && was ? was : id;
        const name = placeOf(own)?.name ?? "…";
        return <span key={own}><button type="button" aria-pressed={id === active} onClick={() => showPlace(own)}>{name} <span>{Array.isArray(lists[own]) ? countIn(own).toLocaleString("en-US") : ""}</span></button><button type="button" aria-label={`Remove ${name}`} onClick={() => dropPlace(id)}><CloseIcon size={11} /></button></span>;
      })}
    </div>
  );
}

export function Results() {
  const { active, filters, data, places, theme, menu, group, hotel: open, lost, followed, was, far, stuck } = getState();
  const list = placeHotels();
  const shown = shownHotels();
  const hotel = selected();
  const place = placeOf(active);
  const name = place?.name ?? "";
  const moved = followed || active.startsWith("@");
  const paused = far && moved;
  const loaded = Array.isArray(list);
  const filtered = isFiltered(filters);
  const failed = data === "failed" || list === "failed";
  const box = useRef<HTMLDivElement>(null);
  useHotelPins();
  // Bring the open hotel into view when it was picked on the map.
  useLayoutEffect(() => {
    const row = open && box.current?.querySelector<HTMLElement>(`[data-hotel="${CSS.escape(open)}"]`);
    const scroller = box.current?.parentElement;
    if (!row || !scroller) return;
    const top = row.offsetTop - scroller.scrollTop;
    if (top < 44 || top + row.offsetHeight > scroller.clientHeight) scroller.scrollTop = row.offsetTop - scroller.clientHeight / 3;
  }, [open, list]);
  // A place's hotels push the links under them away as they arrive. The keyboard's place there stays in sight, and keeps the focus.
  // Not as the list follows the map: whoever moves that looks at something else.
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (loaded && !moved && at?.closest(".list .end") && at.matches(":focus-visible")) at.scrollIntoView({ block: "nearest" });
  }, [loaded]);
  const airport = airportOn();
  const title = paused ? "Zoom in to see hotels" : loaded ? (airport ? `${hotels(shown.length)} near ${airport.code}` : moved ? `${hotels(list.length)} in view` : `${hotels(list.length)} in ${inside(name)}`) : failed ? "Something went wrong" : `Loading hotels${name && ` in ${inside(name)}`}…`;
  const programs = loaded ? new Set(list.map((h) => h.chain)).size : 0;
  return (
    <>
      <Screen pins look={{ ground: theme, credit: "Hotels: All The Places, Overture Maps", label: `Map of hotels in ${inside(name)}` }} said={moved ? "This area" : name} title={title} save={__SAVED__ && place && !moved ? placeItem(place) : undefined} onHome={goHome}
        sub={paused ? "The list pauses when zoomed out" : !loaded ? "" : airport ? `Within ${Math.round(airport.reach / 1.609344)} miles of ${airportName(airport.code)}` : filtered && list.length ? `Showing ${shown.length.toLocaleString("en-US")}` : moved ? "The list follows the map" : [place?.where, programs && `${programs} ${programs === 1 ? "program" : "programs"}`].filter(Boolean).join(", ")}
        action={paused ? undefined : filtered && shown.length ? <button type="button" class="text" onClick={clearFilters}>Show all</button> : loaded && !moved ? <button type="button" class="round" aria-label="Add another place" onClick={() => openSearch(true)}><PlusIcon /></button> : undefined}
        above={<Places />} chips={!paused && loaded && !!list.length && <Programs all={list} />} about={`${paused ? "paused" : followed ? "moved" : active} ${[...filters.chains, ...filters.brands].join()}`}
        card={hotel ? <HotelCard key="hotel" hotel={hotel} /> : group ? <GroupCard key="group" group={group} /> : undefined}
        over={stuck ? <p class="pill" role="status">We couldn't load the hotels here. <button type="button" onClick={() => followMap(stuck)}>Try again</button>{was && <button type="button" onClick={backToPlace}>Back to {inside(placeOf(was)?.name ?? "")}</button>}</p> : far ? <p class="pill" role="status">Zoom in to list hotels</p> : was ? <button type="button" class="pill" onClick={backToPlace}>Back to {inside(placeOf(was)?.name ?? "")}</button> : undefined}>
        <div ref={box} class={!loaded && !failed && !paused ? "loading-hotels" : undefined}>
          {lost && <p class="say" role="status">One of the places in this link isn't on the map any more.</p>}
          {failed && (
            <div class="empty">
              <p>We couldn't load these hotels. Check your connection and try again.</p>
              {/* A reload also picks up the new data when this page has been open since before an update. */}
              <div><button type="button" class="solid" onClick={() => (data === "failed" ? location.reload() : loadHotels(true))}>Try again</button><button type="button" class="quiet" onClick={() => location.reload()}>Reload the page</button></div>
            </div>
          )}
          {paused ? (
            <div class="empty">
              <p role="status">Move closer on the map to list hotels in view.</p>
              {was && <div><button type="button" class="solid" onClick={backToPlace}>Back to {inside(placeOf(was)?.name ?? "")}</button></div>}
            </div>
          ) : (
            <>
              {loaded && !shown.length && <Empty whole={list.length} />}
              {airport ? shown.length > 0 && <NearAirport key={active} list={shown} airport={airport} picked={hotel?.id ?? ""} /> : <HotelList shown={shown} picked={hotel?.id ?? ""} />}
            </>
          )}
        </div>
      </Screen>
      {menu && places.length > 0 && <Menu key={menu} />}
    </>
  );
}
