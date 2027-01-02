// Saved: the places, hotels and routes someone keeps in this browser, in one list and on one map.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { chainOf } from "../../../shared/data.ts";
import { FootNote } from "../about.tsx";
import { Data, type Hotel, type Place } from "../data.ts";
import { age } from "../flights/words.ts";
import type { Net as Flights } from "../flights/net.ts";
import { findHotels } from "../found.ts";
import { BedIcon, ExploreIcon, FullHeartIcon, PlaneIcon, TrainIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { hotelOf, kindOf, placeOf, type Kind, type Saved } from "../saved.ts";
import { readFlights, writeFlights } from "../flights/view.ts";
import { readTrains } from "../trains/view.ts";
import { leads, putBack, Results, reveal } from "../shell/shell.tsx";
import { hoverPlace, useLines } from "../side/onmap.tsx";
import { focusSoon, getState, HAS_FLIGHTS, HAS_TRAINS, leaveBy, loadPlaces, redraw, switchTo, takesBack, visit } from "../store.ts";
import type { Net as Trains } from "../trains/net.ts";
import { Track } from "../track/button.tsx";
import { Heart } from "./heart.tsx";
import { allKnown, GROUPS, groupOf, listed, middle, opens, readGroup, rowOf, sayFlight, sayTrain, sceneOf, writeGroup, type Group, type Row, type Said } from "./page.ts";
import { kept } from "./store.ts";
import "./saved.css";

declare const __TRACK__: boolean;

const LINES = { curved: false, closest: 9 } as const;
const CREDIT = { hotels: "Hotels: All The Places, Overture Maps", flights: 'Flights: <a href="https://www.adsb.lol/">adsb.lol</a> (ODbL)', trains: "Timetables: the railways, under About and credits" };
const NO_SAID: Record<string, Said> = {};

// --- The data of each side, asked for only when something saved needs it ---

type FlightStore = typeof import("../flights/store.ts");
type TrainStore = typeof import("../trains/store.ts");
const stores: { flights?: FlightStore; trains?: TrainStore } = {};
const broken = new Set<"flights" | "trains">();
function wake(side: "flights" | "trains"): void {
  broken.delete(side);
  (side === "flights" ? import("../flights/store.ts").then((m) => { stores.flights = m; }) : import("../trains/store.ts").then((m) => { stores.trains = m; }))
    .catch((error: unknown) => { console.warn(error); broken.add(side); }).then(redraw);
}
const netOf = <N,>(state: { net: N | "loading" | "failed" } | undefined): N | undefined => (state && state.net !== "loading" && state.net !== "failed" ? (state.net as N) : undefined);

/** Worked out one at a time, so that a long list never holds up the page. */
function useSaid<N>(net: N | undefined, items: Saved[], kind: Kind, say: (net: N, at: string) => Said): Record<string, Said> {
  const [made, setMade] = useState<{ net: N | undefined; all: Record<string, Said> }>({ net: undefined, all: {} });
  const all = made.net === net ? made.all : NO_SAID;
  const next = net && items.find((s) => kindOf(s.at) === kind && !all[s.at])?.at;
  useEffect(() => {
    if (!net || !next) return;
    const timer = setTimeout(() => {
      const own = say(net, next);
      setMade((was) => ({ net, all: { ...(was.net === net && was.all), [next]: own } }));
    }, 0);
    return () => clearTimeout(timer);
  }, [net, next]);
  return all;
}

/** Saved hotels as they are in the data now. Null for one that isn't there any more, and "failed" when that can't be known. */
function useHotels(items: Saved[]): { hotels: Map<string, Hotel | null>; failed: boolean; again(): void } {
  const { data } = getState();
  const [found, setFound] = useState<{ hotels: Map<string, Hotel | null>; failed: boolean }>({ hotels: new Map(), failed: false });
  const [turn, setTurn] = useState(0);
  const missing = items.filter((s) => kindOf(s.at) === "hotels" && !found.hotels.has(s.at));
  useEffect(() => {
    if (!(data instanceof Data) || !missing.length) return;
    let gone = false;
    // Each by itself, so that one country that doesn't arrive doesn't keep the rest from being found.
    void Promise.all(missing.map((s) => findHotels([s], (area) => data.hotelsIn(data.place(area)!)).then((now) => [[s.at, now.get(s.at) ?? null] as const], (error: unknown) => { console.warn(error); return []; }))).then((all) => {
      const now = all.flat();
      if (!gone) setFound((was) => ({ hotels: new Map([...was.hotels, ...now]), failed: now.length < missing.length }));
    });
    return () => { gone = true; };
  }, [data, missing.map((s) => s.at).join(" "), turn]);
  return { ...found, again: () => setTurn(turn + 1) };
}

/** The most files of hotels that are downloaded only to know where a place is. A whole country has no one spot. */
const FEW = 2;
function useSpots(items: Saved[]): { spots: Map<string, [number, number]>; tried: Set<string> } {
  const { data } = getState();
  const [spots, setSpots] = useState(new Map<string, [number, number]>());
  const asked = useRef(new Set<string>());
  /** Found, failed or not worth finding. */
  const [tried, setTried] = useState(new Set<string>());
  const end = (at: string) => setTried((was) => new Set(was).add(at));
  useEffect(() => {
    if (!(data instanceof Data)) return;
    for (const { at } of items) {
      if (kindOf(at) !== "places" || asked.current.has(at)) continue;
      asked.current.add(at);
      const place = data.place(placeOf(at));
      if (place?.ring) setSpots((was) => new Map(was).set(at, [place.ring!.lat, place.ring!.lon]));
      else if (place && place.kind !== "country" && place.shards.length <= FEW) {
        data.hotelsIn(place).then((list) => { const spot = middle(list); if (spot) setSpots((was) => new Map(was).set(at, spot)); }, (error: unknown) => { console.warn(error); asked.current.delete(at); }).then(() => end(at));
        continue;
      }
      end(at);
    }
  }, [data, items]);
  return { spots, tried };
}

// --- The list ---

function Mark({ at }: { at: string }) {
  const kind = kindOf(at);
  if (kind === "hotels") return <Swatch chain={chainOf(hotelOf(at))} />;
  return kind === "places" ? <ExploreIcon /> : kind === "flights" ? <PlaneIcon /> : <TrainIcon />;
}

const lights = (id: string) => ({ onMouseEnter: () => hoverPlace(id), onMouseLeave: () => hoverPlace(""), onFocus: (event: { currentTarget: HTMLElement }) => { if (event.currentTarget.matches(":focus-visible")) hoverPlace(id); }, onBlur: () => hoverPlace("") });

/** Opens it, with the focus on its card or its list. */
function show(at: string, open: string): void {
  focusSoon(groupOf(at) === "hotels" || readFlights(at).to || readTrains(at).to ? "card" : "list");
  visit(open, "saved");
}

function Line({ item, row: { name, sub, open }, nonstop }: { item: Saved; row: Row; nonstop: Said["nonstop"] }) {
  const words = <><span class="mark"><Mark at={item.at} /></span><span class="two"><b>{name}</b><span class="sub">{sub}</span></span></>;
  return (
    <li>
      {open ? <button type="button" class="row" {...leads(item.at, () => show(item.at, open))} {...lights(item.at)}>{words}</button> : <div class="row">{words}</div>}
      <Heart item={item} />
      {__TRACK__ && nonstop && open && (
        <Track travelers={[nonstop.pairs.map(({ legs }) => ({ from: legs[0]!.from, to: legs[0]!.to, legs, n: legs.reduce((n, leg) => n + leg.n, 0) }))]}
          route={name} airline={nonstop.airline} back={writeFlights(readFlights(open))} />
      )}
    </li>
  );
}

/** Not the same as nothing saved, and never shown as that. */
function Unread({ what, again, discard }: { what: "all" | string[]; again(): void; discard(): void }) {
  if (what === "all") return <div class="say" role="alert"><p><b>We couldn't read what you saved.</b> Nothing was deleted.</p><button type="button" class="quiet" onClick={again}>Try again</button></div>;
  const [one, names] = [what.length === 1, what.filter(Boolean)];
  return (
    <div class="say" role="alert">
      <p><b>{one ? "One thing" : `${what.length} things`} you saved can't be read any more{names.length > 0 && `: ${names.join(", ")}`}.</b> To keep {one ? "it" : "them"} again, find {one ? "it" : "them"} and press the heart.</p>
      <button type="button" class="quiet" onClick={discard}>Remove {one ? "it" : "them"} from Saved</button>
    </div>
  );
}

const Empty = () => (
  <div class="empty keep">
    <span class="big"><FullHeartIcon /></span>
    <h2>Keep what you find</h2>
    <p>Press the heart on any hotel, place, flight or train, and it's here the next time you plan a trip.</p>
    <div>
      <button type="button" class="solid" onClick={() => switchTo("hotels")}><BedIcon />Find hotels</button>
      {HAS_FLIGHTS && <button type="button" class="quiet" onClick={() => switchTo("flights")}><PlaneIcon />Look at flights</button>}
      {HAS_TRAINS && <button type="button" class="quiet" onClick={() => switchTo("trains")}><TrainIcon />Look at trains</button>}
    </div>
  </div>
);

/** What one part of the list couldn't be checked against. The list itself is here whatever happens. */
const Trouble = ({ what, again }: { what: string; again(): void }) => <div class="say" role="status"><p>We couldn't load {what}, so what it says here may be out of date.</p><button type="button" class="quiet" onClick={again}>Try again</button></div>;

export function SavedList() {
  const { theme, data } = getState();
  const keep = kept();
  const now = keep.list();
  const unread = keep.unread();
  const [works, setWorks] = useState(() => keep.works());
  /** What has been listed since the page was opened. */
  const before = useRef<Saved[]>([]);
  const rowsOf = useRef<HTMLUListElement>(null);
  /** The one that Back came to. */
  const held = useRef<HTMLElement | null>(null);
  const items = useMemo(() => { before.current = listed(now, before.current); return before.current; }, [now]);
  const [group, setGroup] = useState(() => readGroup(location.search));
  const pick = (next: Group | "") => { history.replaceState(null, "", writeGroup(next)); setGroup(next); };
  const shown = useMemo(() => items.filter((s) => !group || groupOf(s.at) === group), [items, group]);

  const [flies, rides] = (["flights", "trains"] as const).map((kind) => items.some((s) => kindOf(s.at) === kind));
  useEffect(() => { if (flies && HAS_FLIGHTS) wake("flights"); }, [flies]);
  useEffect(() => { if (rides && HAS_TRAINS) wake("trains"); }, [rides]);
  const [planes, trains] = [stores.flights?.getFlights(), stores.trains?.getTrains()];
  const [flights, railways] = [netOf<Flights>(planes), netOf<Trains>(trains)];
  const said = { ...useSaid(flights, items, "flights", sayFlight), ...useSaid(railways, items, "trains", sayTrain) };
  // The railways are a download of their own, only for lines that follow them.
  const lines = rides && items.some((s) => kindOf(s.at) === "trains" && said[s.at]?.scene?.routes.length);
  useEffect(() => { if (lines) stores.trains?.loadTracks(); }, [lines, railways]);

  const { hotels, failed, again } = useHotels(items);
  const { spots, tried } = useSpots(items);
  const row = (item: Saved) => {
    const place: Place | null | undefined = data instanceof Data && kindOf(item.at) === "places" ? (data.place(placeOf(item.at)) ?? null) : undefined;
    return rowOf(item, { hotel: hotels.get(item.at), place, said: said[item.at] });
  };
  const active = new Set(now.map((s) => s.at));
  const on = shown.filter((s) => active.has(s.at));
  const ats = on.map((s) => s.at).join(" ");
  // Said once, when all that can be known is, or the map would move for each.
  const lost = { places: data === "failed", hotels: true, flights: !HAS_FLIGHTS || broken.has("flights") || planes?.net === "failed", trains: !HAS_TRAINS || broken.has("trains") || trains?.net === "failed" };
  const whole = allKnown(items, (at) => !!said[at] || tried.has(at), lost);
  const settled = useRef(false);
  settled.current ||= whole && items.length > 0 && data !== "failed";
  const scene = useMemo(() => ({ ...sceneOf(`saved ${group}`, on, {
    said: (at) => said[at],
    spot: ({ at, spot }) => { const hotel = hotels.get(at); return hotel ? [hotel.lat, hotel.lon] : hotel === null ? undefined : spot ?? spots.get(at); },
    tracks: trains?.tracks,
  }), more: String(settled.current) }), [group, ats, Object.keys(said).length, hotels, spots, trains?.tracks, settled.current]);
  useLines({ scene, ground: theme, look: LINES, onPick: (id) => { const item = items.find((s) => s.at === opens(id)); const open = item && row(item).open; if (open) { leaveBy(item!.at, rowsOf.current?.closest(".list")?.scrollTop ?? 0); show(item!.at, open); } } });
  useEffect(() => { document.title = "Saved · Pinpoints"; }, []);
  // Back from something saved is at the same place in the list, with the focus on it. It may have been taken off since.
  useLayoutEffect(() => {
    const by = takesBack();
    if (by && !(rowsOf.current && putBack(by, rowsOf.current.closest<HTMLElement>(".list")!))) { focusSoon("list"); redraw(); }
    else if (by) held.current = document.activeElement as HTMLElement;
    // Until the person does something.
    const free = () => { held.current = null; };
    const does = ["pointerdown", "wheel", "keydown"] as const;
    for (const type of does) document.addEventListener(type, free, { capture: true, passive: true });
    return () => { for (const type of does) document.removeEventListener(type, free, { capture: true }); };
  }, []);
  // The rows above it grow when what the data says about them comes, and not every browser makes up for that.
  useLayoutEffect(() => { if (held.current) reveal(held.current); });

  const count = (g: Group | "") => now.filter((s) => !g || groupOf(s.at) === g).length;
  const kinds = new Set(items.map((s) => kindOf(s.at)));
  const credit = [(kinds.has("hotels") || kinds.has("places")) && CREDIT.hotels, kinds.has("flights") && CREDIT.flights, kinds.has("trains") && CREDIT.trains].filter(Boolean).join(" | ");
  const old = flights && age(flights.to) === "gone";
  return (
    <Results look={{ ground: theme, credit, label: "Map of what you saved" }} said="" title="Saved shortlist" sub={items.length ? "Saved on this device" : ""} about={`saved ${group}`} onHome={() => visit("/")}
      chips={items.length > 0 && <div class="pick kinds" role="group" aria-label="What to show">{([["", "All"], ...GROUPS] as [Group | "", string][]).map(([key, name]) => <button type="button" key={key} aria-pressed={group === key} onClick={() => pick(key)}>{name}{count(key) > 0 && ` (${count(key)})`}</button>)}</div>}
      foot={<>{items.length > 0 && <p>Kept only in this browser. Some browsers clear it when you haven't been here for a while.</p>}<FootNote /></>}>
      {unread.length > 0 && <Unread what={unread} again={() => { keep.again(); setWorks(keep.works()); }} discard={() => { keep.discard(); focusSoon("list"); redraw(); }} />}
      {!works && unread !== "all" && <div class="note" role="note"><p><b>This browser isn't keeping anything for us.</b> It may be a private window, or out of space.</p></div>}
      {!items.length ? !unread.length && <Empty /> : (
        <>
          {shown.length ? <ul class="kept" ref={rowsOf}>{shown.map((item) => <Line key={item.at} item={item} row={row(item)} nonstop={__TRACK__ && !old && active.has(item.at) ? said[item.at]?.nonstop : undefined} />)}</ul>
            : <div class="empty"><p role="status">You haven't saved any {group} yet.</p></div>}
          {!kinds.has("hotels") && !kinds.has("places") ? null : data === "failed" ? <Trouble what="the hotels" again={loadPlaces} /> : failed && <Trouble what="the hotels" again={again} />}
          {flies && (broken.has("flights") || planes?.net === "failed") && <Trouble what="the flights" again={() => (stores.flights ? stores.flights.loadFlights() : wake("flights"))} />}
          {rides && (broken.has("trains") || trains?.net === "failed") && <Trouble what="the trains" again={() => (stores.trains ? stores.trains.loadTrains() : wake("trains"))} />}
          {old && <p class="say">The flights we have are too old to go by, so only the routes are listed.</p>}
        </>
      )}
    </Results>
  );
}
