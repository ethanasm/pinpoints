// The results screen: tabs, the list by chain, the open hotel, and the map.
import { memo } from "preact/compat";
import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ChainId } from "../../shared/chains.ts";
import type { Hotel } from "./data.ts";
import { Dialog } from "./dialog.tsx";
import { byChain, chainName, isFiltered } from "./filter.ts";
import { Chips, Finder, Input, Suggestions } from "./finder.tsx";
import { FootNote } from "./about.tsx";
import { km } from "../../shared/geo.ts";
import { BackIcon, CloseIcon, SearchIcon } from "./icons.tsx";
import { Logo, Swatch } from "./logo.tsx";
import { GooglePanel, HAS_GOOGLE, LIFT, lifted, photosOpen } from "./google.tsx";
import { hoverPin, MapView } from "./mapview.tsx";
import { brandName, Menu, MenuButton } from "./menu.tsx";
import { SideSwitch } from "./switch.tsx";
import { clearFilters, closeCard, countIn, getState, goHome, loadHotels, openGroup, openHotel, openSearch, placeHotels, placeOf, selected, set, shownHotels, showPlace, shutSearch, takesFocus } from "./store.ts";
import { brandAndChain, confirmed, googleMaps, hotels, inside, missingBrand, website } from "./text.ts";

/** Rows drawn for each chain before "Show more". France has thousands, which would stall a phone. */
const PAGE = 60;
const NONE: Hotel[] = [];

const Row = ({ hotel, on }: { hotel: Hotel; on: boolean }) => (
  <button type="button" class={on ? "row on" : "row"} data-hotel={hotel.id} aria-current={on || undefined} onClick={() => openHotel(hotel)}
    onMouseEnter={() => hoverPin(hotel)} onMouseLeave={() => hoverPin(undefined)} onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) hoverPin(hotel); }} onBlur={() => hoverPin(undefined)}>
    <span class="name">{hotel.name}</span>
    {missingBrand(hotel) && <span class="sub">{missingBrand(hotel)}</span>}
  </button>
);

const Group = memo(({ chain, list, picked }: { chain: ChainId; list: Hotel[]; picked: string }) => {
  const [limit, setLimit] = useState(PAGE);
  const rows = list.slice(0, limit);
  const far = picked && list.findIndex((h) => h.id === picked) >= limit ? list.find((h) => h.id === picked) : undefined;
  return (
    <section>
      <h2 class="chain"><span><Swatch chain={chain} /><Logo chain={chain} />{chainName(chain)}</span><span class="sub">{list.length.toLocaleString("en-US")}</span></h2>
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

/** Nothing matched: say so, and offer every way out. */
function Empty({ whole }: { whole: number }) {
  const { filters, places, active } = getState();
  const name = placeOf(active)?.name ?? "";
  const picked = filters.brands.size ? [...filters.brands].map(brandName) : [...filters.chains].map(chainName);
  const elsewhere = places.filter((id) => id !== active && countIn(id));
  // Only a searched part of the map can have none at all.
  if (!whole) return <div class="empty"><p role="status">None of the seven chains has a hotel in {inside(name)}. Move the map and search again.</p></div>;
  return (
    <div class="empty">
      <p role="status">{picked.length === 1 ? `No ${picked[0]!.replace(/ Hotels$/, "")} hotels in ${inside(name)}.` : `None of the ${filters.brands.size ? "brands" : "chains"} you picked are in ${inside(name)}.`}</p>
      <div>
        {elsewhere.map((id) => <button type="button" class="quiet" key={id} onClick={() => showPlace(id)}>See {countIn(id)} in {inside(placeOf(id)!.name)}</button>)}
        <button type="button" class="solid" onClick={clearFilters}>Show all {hotels(whole)}</button>
      </div>
    </div>
  );
}

/** Shuts the card and puts the focus back on the hotel's row, or on the list if it has none. */
function leaveCard(): void {
  const { hotel } = getState();
  closeCard();
  const row = hotel && document.querySelector<HTMLElement>(`[data-hotel="${CSS.escape(hotel)}"]`);
  (row || document.querySelector<HTMLElement>(".total h1"))?.focus({ preventScroll: true });
}

function Card() {
  const { group, back, phone } = getState();
  const hotel = selected();
  const title = useRef<HTMLHeadingElement>(null);
  /** The hotel that Google showed nothing for, or not yet. Its panel has a link to Google Maps, so the card's own is only for then. */
  const [without, setWithout] = useState("");
  const all = placeHotels();
  const maps = !HAS_GOOGLE || without === hotel?.id;
  useLayoutEffect(() => {
    if (takesFocus("card")) title.current?.focus({ preventScroll: true });
  }, [hotel, group]);
  const shut = <button type="button" class="shut" aria-label="Close" onClick={leaveCard}><CloseIcon /></button>;
  if (group) {
    return (
      <div class="card" role="region" aria-label="Hotels here">
        <div class="head"><h2 ref={title} tabIndex={-1}>{hotels(group.length)} around here</h2>{shut}</div>
        <div class="rows">
          {group.map((h) => <button type="button" class="row" key={h.id} onClick={() => openHotel(h, group)}><span class="name bold">{h.name}</span><span class="sub"><Swatch chain={h.chain} />{brandAndChain(h)}</span></button>)}
        </div>
      </div>
    );
  }
  if (!hotel) return null;
  const near = phone ? shownHotels().filter((h) => h !== hotel && km(h, hotel) < 10).sort((a, b) => km(a, hotel) - km(b, hotel)).slice(0, 3) : [];
  return (
    <div class="card" role="region" aria-label={hotel.name}>
      {back && <button type="button" class="text back" onClick={() => openGroup(back)}><BackIcon />All {hotels(back.length)} here</button>}
      <div class="head"><h2 ref={title} tabIndex={-1}>{hotel.name}</h2>{shut}</div>
      <div class={maps ? "facts both" : "facts"}>
        <p class="who"><Swatch chain={hotel.chain} />{brandAndChain(hotel)}</p>
        <div class="links">
          {website(hotel) && <a class="solid" href={website(hotel)} target="_blank" rel="noopener noreferrer" aria-label="Hotel website">Website</a>}
          {maps && <a class="quiet" href={googleMaps(hotel)} target="_blank" rel="noopener noreferrer">Google Maps</a>}
        </div>
      </div>
      {/* The key starts it afresh for each hotel. */}
      {HAS_GOOGLE && <GooglePanel key={hotel.id} hotel={hotel} others={Array.isArray(all) ? all : NONE} onAnswer={(shown) => setWithout(shown ? "" : hotel.id)} />}
      <p class="sub fine">{[hotel.street, hotel.area].filter(Boolean).join(", ")}<br />{confirmed(hotel)}{hotel.approx && " The pin is near the hotel, not on it."}</p>
      {!!near.length && <><h3>Nearby</h3><div class="rows">{near.map((h) => <button type="button" class="row" key={h.id} onClick={() => openHotel(h)}><span class="name">{h.name}</span></button>)}</div></>}
    </div>
  );
}

function List() {
  const { active, filters, data, places, phone, tall, hotel, lost } = getState();
  const list = placeHotels();
  const shown = shownHotels();
  const name = placeOf(active)?.name ?? "";
  const box = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // Picking a place on the start screen or a phone takes away what had the focus.
  useLayoutEffect(() => {
    if (takesFocus("list") && document.activeElement === document.body) title.current?.focus();
  }, [active]);
  useLayoutEffect(() => box.current?.scrollTo(0, 0), [active, filters]);
  // Bring the open hotel into view when it was picked on the map.
  useLayoutEffect(() => {
    const row = hotel && box.current?.querySelector<HTMLElement>(`[data-hotel="${CSS.escape(hotel)}"]`);
    if (!row || !box.current) return;
    const top = row.offsetTop - box.current.scrollTop;
    if (top < 44 || top + row.offsetHeight > box.current.clientHeight) box.current.scrollTop = row.offsetTop - box.current.clientHeight / 3;
  }, [hotel, list]);

  const loaded = Array.isArray(list);
  const filtered = isFiltered(filters);
  const failed = data === "failed" || list === "failed";
  return (
    <>
      {places.length > 1 && (
        <div class="tabs" role="group" aria-label="Your places">
          {places.map((id) => (
            <button type="button" key={id} aria-pressed={id === active} onClick={() => showPlace(id)}>{placeOf(id)?.name ?? "…"} <span>{Array.isArray(getState().hotels[id]) ? countIn(id).toLocaleString("en-US") : ""}</span></button>
          ))}
        </div>
      )}
      <div class="total">
        <h1 ref={title} tabIndex={-1} aria-live="polite">{loaded ? `${filtered && list.length ? `${shown.length.toLocaleString("en-US")} of ` : ""}${hotels(list.length)}${phone && places.length > 1 ? "" : ` in ${inside(name)}`}` : failed ? "Something went wrong" : `Loading hotels${name && ` in ${inside(name)}`}…`}</h1>
        {filtered && !!shown.length && <button type="button" class="text" onClick={clearFilters}>Clear filters</button>}
        {phone && <button type="button" class="text" aria-expanded={tall} onClick={() => set({ tall: !tall })}>{tall ? "Show map" : "Full list"}</button>}
      </div>
      <div class="scroll" ref={box}>
        {lost && <p class="gone" role="status">One of the places in this link isn't on the map any more.</p>}
        {failed && (
          <div class="empty">
            <p>We couldn't load these hotels. Check your connection and try again.</p>
            {/* A reload also picks up the new data when this page has been open since before an update. */}
            <div><button type="button" class="solid" onClick={() => (data === "failed" ? location.reload() : loadHotels(true))}>Try again</button><button type="button" class="quiet" onClick={() => location.reload()}>Reload the page</button></div>
          </div>
        )}
        {loaded && !shown.length && <Empty whole={list.length} />}
        <HotelList shown={shown} picked={selected()?.id ?? ""} />
        {phone && <FootNote />}
      </div>
      {!phone && <FootNote />}
    </>
  );
}

const joined = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names[0]} and ${names.length - 1} more`);

/** The phone's search, over the whole screen. */
export function FindScreen() {
  const { places } = getState();
  return (
    <Dialog label="Choose places" class="find" onClose={shutSearch}>
      <div class="bar"><div class="field"><SearchIcon /><Input hint="Region, island or city" open focus /></div><button type="button" class="text" onClick={shutSearch}>{places.length ? "Done" : "Cancel"}</button></div>
      {!!places.length && <div class="chips"><Chips ids={places} /></div>}
      <div class="list"><Suggestions /></div>
    </Dialog>
  );
}

export function Results() {
  const { phone, places, active, menu, group, tall } = getState();
  const list = placeHotels();
  const whole = Array.isArray(list) ? list : NONE;
  const hotel = selected();
  const names = places.map((id) => placeOf(id)?.name ?? "…");
  const open = !!hotel || !!group;
  // Before the card is painted, so that a quick Escape isn't missed.
  useLayoutEffect(() => {
    const escape = (event: KeyboardEvent) => {
      const { menu, about, finding } = getState();
      if (event.key === "Escape" && !event.defaultPrevented && !menu && !about && !finding && !photosOpen()) leaveCard();
    };
    if (!open) return;
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  return (
    <main class={`results${tall && !open ? " tall" : ""}${hotel && lifted() ? " lifted" : ""}`} style={{ "--lift": `${LIFT}px` }}>
      <header>
        <button type="button" class="brand" aria-label="Pinpoints, start again" onClick={goHome}>Pinpoints</button>
        <SideSwitch />
        {phone
          ? <button type="button" class="field where" aria-label={`Places: ${names.join(", ")}. Add or remove`} onClick={openSearch}><SearchIcon /><span>{joined(names)}</span><b>Add</b></button>
          : <Finder hint="Add another place" />}
        <MenuButton menu="chain" />
        <MenuButton menu="brand" />
      </header>
      {/* On a phone an open hotel takes the list's place. The list stays, hidden, to keep its scroll. */}
      <div class="side"><div class="pane" hidden={phone && open}><List /></div>{phone && open && <div class="scroll"><Card /></div>}</div>
      <MapView place={active} box={placeOf(active)?.box} name={inside(placeOf(active)?.name ?? "")} whole={whole} shown={shownHotels()} hotel={hotel} group={group} />
      {!phone && open && <Card />}
      {menu && <Menu key={menu} />}
    </main>
  );
}
