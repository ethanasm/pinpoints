// The frame every screen stands in: the map to every edge, and on top of it either the start screen or a panel with a card.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { BackIcon, BedIcon, CloseIcon, ExploreIcon, FullHeartIcon, HeartIcon, Mark, MinusIcon, MoonIcon, NextIcon, PlaneIcon, PlusIcon, PreviousIcon, SunIcon, TrainIcon } from "../icons.tsx";
import { withStage } from "../stage/view.tsx";
import { cameFrom, fromSaved, getState, goBack, HAS_EXPLORE, HAS_FLIGHTS, HAS_SAVED, HAS_TRAINS, leaveBy, set, setTheme, switchTo, takesBack, takesFocus, type Left, type Sheet } from "../store.ts";
import type { Side } from "../url.ts";
import { FootNote } from "../about.tsx";
import type { Item } from "../saved.ts";
import { Heart } from "../saved/heart.tsx";
import { AccountButton } from "./account.tsx";
import { Find } from "./find.tsx";
import { Frame, Globe, MapCredit, useSize, type MapLook } from "./frame.tsx";
import type { Cover } from "../stage/camera.ts";
import { coverOf, noteHeight, sheetHeight, type Size } from "./layout.ts";

declare const __SAVED__: boolean;

// --- Hotels, Flights or Trains ---

/** Set while switching: the button pressed is drawn again on the other side, and should keep the focus. */
let pressed = false;
declare const __NEXT__: boolean;
const SIDES: [Side, string, () => preact.JSX.Element, boolean][] = [["explore", "Explore", ExploreIcon, HAS_EXPLORE], ["hotels", "Hotels", BedIcon, true], ["flights", "Flights", PlaneIcon, HAS_FLIGHTS], ["trains", "Trains", TrainIcon, HAS_TRAINS], ["saved", "Saved", HeartIcon, HAS_SAVED]];
export function SideTabs({ nav = false }: { nav?: boolean }) {
  const { side } = getState();
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const own = box.current;
    if (pressed) own?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    pressed = false;
    // The other sides can take a moment to load, and then this is drawn again without a press.
    return () => { if (own?.contains(document.activeElement)) pressed = true; };
  }, []);
  if (!HAS_FLIGHTS && !HAS_TRAINS) return null;
  return (
    <div class={nav ? "nav" : "tabs"} role={nav ? "navigation" : "group"} aria-label="What to look for" ref={box}>
      {SIDES.map(([to, name, Icon, has]) => has && <button type="button" key={to} aria-pressed={side === to} onClick={() => { pressed = side !== to; switchTo(to); }}>{to === "saved" && side === to ? <FullHeartIcon /> : <Icon />}<span>{name}</span></button>)}
    </div>
  );
}

// --- The start screen ---

export interface Try { name: string; note?: string; go(): void }

/** What had the focus on a screen that another one is taking the place of, such as one that was still loading. */
let held = "";
/** Hands the focus on to what is called the same on the screen that comes next: an example to start with, or a link at the foot. */
function useHandOn<T extends HTMLElement>() {
  const screen = useRef<T>(null);
  useLayoutEffect(() => {
    const own = screen.current!;
    const same = held && [...own.querySelectorAll<HTMLElement>(".tries button, .foot :is(a, button)")].find((e) => e.textContent === held);
    if (same && (!document.activeElement || document.activeElement === document.body)) {
      same.focus({ preventScroll: true });
      if (same.matches(":focus-visible")) same.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    return () => {
      const at = document.activeElement;
      if (!at?.closest(".tries, .foot") || !own.contains(at)) return;
      held = at.textContent ?? "";
      // The next one is drawn in the same go, or there is none.
      queueMicrotask(() => { held = ""; });
    };
  }, []);
  return screen;
}

/** `over` is the point the globe is seen from above. What a side draws on the globe is its own. */
export function Start({ title, lead, tries, over, spin = false, lost, look, credit, children }: {
  title: string; lead: string; tries: Try[]; over: [lon: number, lat: number]; spin?: boolean;
  /** Why the page someone asked for isn't here. */
  lost?: string;
  look: Omit<MapLook, "ground">;
  /** Under it all, beside the site's own note. */
  credit?: ComponentChildren;
  /** In place of the search, or under it. */
  children?: ComponentChildren;
}) {
  const { phone } = getState();
  const screen = useHandOn();
  return (
    <Globe over={over} spin={spin} look={look}>
      <main class="start" ref={screen}>
        <p class="word"><Mark size={phone ? 34 : 42} />Pinpoints</p>
        <AccountButton />
        <div class="hero">
          <h1>{title}</h1>
          <p class="lead">{lead}</p>
          {!phone && <SideTabs />}
          <Find big />
          {lost && <p class="lost" role="status">{lost}</p>}
          {children}
          {!!tries.length && <div class="tries" role="group" aria-label="To start with"
            // Where they are one row, a mouse has only its wheel to get to the last ones, and Tab can stop at one that is half out of it.
            // Not for a click: the row would move away from under it.
            onFocusIn={(event) => { const at = event.target as HTMLElement; if (at.matches(":focus-visible")) at.scrollIntoView({ block: "nearest", inline: "nearest" }); }}
            onWheel={(event) => { if (!event.deltaX) event.currentTarget.scrollLeft += event.deltaY; }}>{tries.map((t) => <button type="button" key={t.name} onClick={t.go}>{t.name}{t.note && <span> {t.note}</span>}</button>)}</div>}
        </div>
        <div class="foots"><FootNote />{credit}
          {phone && <MapCredit />}</div>
      </main>
      {phone && <SideTabs nav />}
    </Globe>
  );
}

// --- The sheet that a phone's list and card stand on ---

function useSheet(size: Size, card: boolean, over = 0) {
  const { sheet, phone } = getState();
  const [live, setLive] = useState<number | null>(null);
  const grip = useRef<{ y: number; from: number; moved: boolean } | null>(null);
  /** A mouse clicks at the end of a drag too. */
  const dragged = useRef(false);
  const height = live ?? sheetHeight(sheet, size, card, over);
  const at = (s: Sheet) => sheetHeight(s, size, card, over);
  const next = (): Sheet => (sheet === "full" ? "half" : "full");
  if (!phone) return { style: undefined, grab: null, live: false };
  const grab = (
    <button type="button" class="grab" aria-label={sheet === "full" ? "Show the map" : "Show more of the list"} aria-expanded={sheet === "full"}
      // Not when the finger lifts: the click that follows would land on what has slid under it by then.
      onClick={(event) => { const drag = dragged.current && event.detail > 0; dragged.current = false; if (!drag) set({ sheet: next() }); }}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); dragged.current = false; grip.current = { y: event.clientY, from: height, moved: false }; }}
      onPointerMove={(event) => {
        const g = grip.current;
        if (!g) return;
        const by = g.y - event.clientY;
        if (Math.abs(by) > 4) g.moved = dragged.current = true;
        if (g.moved) setLive(Math.max(at("peek") - 20, Math.min(at("full"), g.from + by)));
      }}
      onPointerCancel={() => { grip.current = null; setLive(null); }}
      onPointerUp={() => {
        const g = grip.current;
        grip.current = null;
        if (!g?.moved) return;
        setLive(null);
        const sizes: Sheet[] = ["peek", "half", "full"];
        set({ sheet: sizes.sort((a, b) => Math.abs(at(a) - height) - Math.abs(at(b) - height))[0]! });
      }} />
  );
  return { style: { height: `${Math.round(height)}px` }, grab, live: live !== null };
}

// --- A place, an airport, a train: whatever was searched for ---

export interface ResultsProps {
  look: MapLook;
  /** What the search box says is on show. */
  said: string;
  title: string;
  sub?: ComponentChildren;
  /** What the title is about, when it can be saved. */
  save?: Item | undefined;
  /** Beside the title, such as "Show all". */
  action?: ComponentChildren;
  /** Beside the search, such as a second place to leave from. */
  beside?: ComponentChildren;
  /** Over the title: tabs, or the way back to a wider list. */
  above?: ComponentChildren;
  /** Under the title: filters, and choices such as the day. They stay when the list is scrolled. */
  chips?: ComponentChildren;
  /** The list. */
  children: ComponentChildren;
  /** Under the list. */
  foot?: ComponentChildren;
  /** A <Card>, for one hotel or one route. A phone shows it in place of the list. */
  card?: ComponentChildren;
  /** On the map: a way back, what the colours mean, a trip to play. */
  over?: ComponentChildren;
  /** How much of the map's edges `over` takes, so that what the map shows isn't under it. */
  clear?: Partial<Cover>;
  /** What it is about, such as the address. When this changes the list starts from the top again. */
  about: string;
  /** The map keeps more of a low phone, where pins and credits need the room. */
  pins?: boolean;
  onHome(): void;
}

/** Up to this height what stands under the list goes along with it, so that the list has the room. */
const low = __NEXT__ ? 800 : 620;
/** In the new look a wide screen shows the card in place of the list too, in the one panel, so that the map keeps its room. */
const docked = __NEXT__;

export function Results({ look, said, title, sub, save, action, beside, above, chips, children, foot, card, over, clear, about, pins = false, onHome }: ResultsProps) {
  const { phone, sheet, theme } = getState();
  const size = useSize();
  const list = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** Half a sheet is as high for the list as for the card, so that the map stays when one is opened. */
  const tall = docked && !(pins && size.height <= 600);
  useFocusInSight(size, phone);
  const { style, grab, live } = useSheet(size, tall, clear?.bottom);
  const away = docked && !phone && !!card;
  // Not only when it is about something else: the same place can be searched for again.
  // Picking something on the start screen or a phone takes away what had the focus.
  useLayoutEffect(() => { if (takesFocus("list") && (!document.activeElement || document.activeElement === document.body)) heading.current?.focus(); });
  // Taken away for a card, a list forgets how far it was scrolled in some browsers.
  const scrolled = useRef(0);
  useLayoutEffect(() => { if (docked && !card) list.current?.scrollTo(0, scrolled.current); }, [!card]);
  useLayoutEffect(() => { scrolled.current = 0; list.current?.scrollTo(0, 0); }, [about]);
  // After the list is at its top, which would put a link under it out of sight.
  const screen = useHandOn();
  const home = <button type="button" class="home" aria-label="Pinpoints, start again" onClick={onHome}><Mark size={40} /></button>;
  const rest = (
    <>
      {__SAVED__ && !card && fromSaved() && <div class="from"><BackToSaved /></div>}
      {__NEXT__ && !card && wentFrom() && <div class="from"><BackToAirport /></div>}
      {above}
      <div class="title"><div><h1 ref={heading} tabIndex={-1} aria-live="polite">{title}</h1>{sub && <p>{sub}</p>}</div>{action}{__SAVED__ && save && <Heart item={save} />}</div>
      {chips}
      <div class="list" ref={list} onScroll={(event) => { if (event.currentTarget.offsetParent) scrolled.current = event.currentTarget.scrollTop; }}>{children}{(phone || size.height <= low) && <div class="end">{foot ?? <FootNote />}</div>}</div>
      {!phone && size.height > low && <div class="end">{foot ?? <FootNote />}</div>}
    </>
  );
  const panel = (
    <div class={`panel${live ? " live" : ""}`} style={style} hidden={phone && !!card}>
      {grab}
      {!phone && <div class="bar"><Find said={said}>{home}</Find>{beside}<SideTabs /></div>}
      {docked ? <div class="rest" hidden={away}>{rest}</div> : rest}
    </div>
  );
  const cover = coverOf(size, phone, sheet, docked ? phone && (tall || !!card) : !!card, clear?.bottom);
  if (docked && phone) cover.top += noteHeight(size, !!getState().mapProblem);
  return (
    <Frame size={size} cover={cover} look={look} start={false} {...(clear && { clear })}>
      {/* The panel comes first for a keyboard and a screen reader. */}
      <main class="results" ref={screen}>
        {phone && <div class="mtop"><Find said={said}>{home}</Find>{beside}</div>}
        {docked ? <div class={away ? "dock with" : "dock"}>{panel}{card}</div> : <>{panel}{card}</>}
        <div class="over">{over}</div>
        <div class="tools">
          <AccountButton />
          <button type="button" aria-label={theme === "dark" ? "Light colors" : "Dark colors"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <SunIcon /> : <MoonIcon />}</button>
          {!phone && <div><button type="button" aria-label="Zoom in" onClick={() => zoom(1)}><PlusIcon /></button><button type="button" aria-label="Zoom out" onClick={() => zoom(-1)}><MinusIcon /></button></div>}
        </div>
      </main>
      {phone && <SideTabs nav />}
    </Frame>
  );
}
const zoom = (by: 1 | -1) => { withStage(({ map }) => { if (by > 0) map.zoomIn(); else map.zoomOut(); })(); };

const BackToSaved = () => <button type="button" class="text back" aria-label="Back to Saved" onClick={goBack}><BackIcon /><span>Saved</span></button>;
/** An airport in Explore or Flights that led to its hotels, or to the flights there. */
const wentFrom = () => { const from = cameFrom(); return from && from !== "saved" ? from : undefined; };
const BackToAirport = () => <button type="button" class="text back" aria-label={`Back to ${SIDES.find(([id]) => id === wentFrom())![1]}`} onClick={goBack}><BackIcon /><span>Back</span></button>;

/** Into sight, with the name of the airport it is at. */
export const reveal = (e: HTMLElement) => { for (const at of [e.closest("section"), e]) at?.scrollIntoView({ block: "nearest" }); };
/** Scrolls what was left to where it was, and gives the button that led away the focus. False when that is gone. */
export function putBack(by: Left, box: HTMLElement): boolean {
  box.scrollTop = by.top;
  const button = [...box.querySelectorAll<HTMLElement>("[data-by]")].find((e) => e.dataset["by"] === by.button);
  if (button) { button.focus({ preventScroll: true }); reveal(button); }
  return !!button;
}
/** Whether what has the focus in a list or a card can be seen there, or nothing when nothing in one has it. */
function focusInSight(): boolean | undefined {
  const e = document.activeElement;
  const box = e?.closest(".in, .list");
  if (!e || !box) return undefined;
  const [own, open] = [e.getBoundingClientRect(), box.getBoundingClientRect()];
  // A row at the edge can stick out a little: rows have uneven heights, and Safari scrolls by whole pixels.
  return own.top >= open.top - 2 && own.bottom <= open.bottom + 2;
}
const toSight = () => { if (focusInSight() === false) reveal(document.activeElement as HTMLElement); };
/** A sheet takes a moment to reach its new height, and longer on a slow phone. */
const sheetMoves = () => document.getAnimations().some((a) => a instanceof CSSTransition && a.transitionProperty === "height");
/**
 * When the window changes, the panel takes another shape, and what has the focus in it can end up out of sight. It is brought
 * back, unless the person had scrolled away from it.
 */
function useFocusInSight(size: Size, phone: boolean): void {
  const sighted = useRef<boolean | undefined>(undefined);
  const first = useRef(true);
  /** Set until the panel has its new shape. What can be seen on the way there says nothing. */
  const moving = useRef(false);
  useEffect(() => {
    const look = () => { if (!moving.current) sighted.current = focusInSight(); };
    // The browser brings what gets the focus into sight itself, in its own time, and what loads then can push it out again.
    let since = -Infinity;
    let last: EventTarget | null = document.activeElement;
    // Someone who comes back to the window gives the focus again to what had it, wherever that is by now.
    const focused = ({ target }: Event) => { const same = target === last; last = target; if (same || moving.current) return; since = performance.now(); sighted.current = !!document.activeElement?.closest(".in, .list"); };
    const scrolled = () => { if (performance.now() - since > 300) look(); };
    const own = () => { moving.current = false; since = -Infinity; };
    look();
    const all: [string, (event: Event) => void][] = [["focusin", focused], ["scroll", scrolled], ["pointerdown", own], ["wheel", own], ["keydown", own]];
    for (const [type, act] of all) document.addEventListener(type, act, { capture: true, passive: true });
    return () => { for (const [type, act] of all) document.removeEventListener(type, act, { capture: true }); };
  }, []);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    moving.current = !!sighted.current;
    if (!moving.current) return undefined;
    toSight();
    const settle = setInterval(() => {
      if (moving.current && sheetMoves()) return;
      clearInterval(settle);
      if (!moving.current) return;
      toSight();
      moving.current = false;
      sighted.current = focusInSight();
    }, 100);
    return () => clearInterval(settle);
  }, [size, phone]);
}

/**
 * For a card with buttons that lead to another side, each with a name of its own in `data-by`. Back from there gives the
 * button that was pressed the focus: two airports can have the same number of Hyatts. It is also where the card was scrolled to.
 */
export function useWayBack() {
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (!__NEXT__) return;
    const by = takesBack();
    const at = document.activeElement;
    // The list that this is shown in place of may still have it.
    if (by === null || (at && at !== document.body && !at.closest("[hidden]"))) return;
    const card = title.current!.closest(".card")!;
    if (!by || !putBack(by, card.querySelector<HTMLElement>(".in")!)) title.current!.focus({ preventScroll: true });
  }, []);
  return title;
}
/** What to give such a button. */
export const leads = (button: string, go: () => void) => ({ "data-by": button, onClick: ({ currentTarget }: { currentTarget: HTMLElement }) => { leaveBy(button, currentTarget.closest(".in, .list")?.scrollTop ?? 0); go(); } });

/** One thing, opened: a hotel or a route. `at` says where it is among the others, "3 of 36". */
export function Card({ label, list, results, at, back, save, photo, onPrevious, onNext, onClose, escape = () => true, what, children }: {
  label: string;
  /** What the list it was opened from is of, for the way back to it. */
  list?: string | undefined;
  /** How many that list has, "78 results". The way back says it, and is then the only one. */
  results?: string;
  at?: string; back?: ComponentChildren; save?: Item | undefined; photo?: ComponentChildren;
  onPrevious?: () => void; onNext?: () => void; onClose: () => void;
  /** Whether Escape shuts it just now. */
  escape?: () => boolean;
  /** "hotel", for the names of the buttons. */
  what: string;
  children: ComponentChildren;
}) {
  const size = useSize();
  const side = SIDES.find(([id]) => id === getState().side)![1];
  const { style, grab, live } = useSheet(size, true);
  const box = useRef<HTMLElement>(null);
  const now = useRef({ onClose, escape });
  now.current = { onClose, escape };
  // Before the card is painted, so that a quick Escape isn't missed.
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { menu, about, finding } = getState();
      if (event.key === "Escape" && !event.defaultPrevented && !menu && !about && !finding && !document.querySelector("dialog[open]") && now.current.escape()) now.current.onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  useLayoutEffect(() => {
    box.current?.querySelector(".in")?.scrollTo(0, 0);
    if (takesFocus("card")) box.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [label]);
  // Asked for again, as when a search is shut over a card that stays.
  useLayoutEffect(() => { if (takesFocus("card") && (!document.activeElement || document.activeElement === document.body)) box.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true }); });
  return (
    <aside class={`card${live ? " live" : ""}`} role="region" aria-label={label} style={style} ref={box}>
      {grab}
      <div class="round-row">
        {__SAVED__ && fromSaved() ? <BackToSaved /> : __NEXT__ && getState().side === "flights" && wentFrom() ? <BackToAirport /> : results ? <button type="button" class="text back all" aria-label={`Back to ${results}${list ? `, ${list}` : ""}`} onClick={onClose}><BackIcon /><span>{results}</span></button> : __NEXT__ && list && <button type="button" class="text back" aria-label={`Back to ${side}, ${list}`} onClick={onClose}><BackIcon /><span>{side}</span></button>}
        {back}{at && <span class="at">{at}</span>}
        {__SAVED__ && save && <Heart item={save} />}
        {onPrevious && <button type="button" class="round" aria-label={`Previous ${what}`} onClick={onPrevious}><PreviousIcon /></button>}
        {onNext && <button type="button" class="round" aria-label={`Next ${what}`} onClick={onNext}><NextIcon /></button>}
        {!(results && !(__SAVED__ && fromSaved())) && <button type="button" class="round" aria-label="Close" onClick={onClose}><CloseIcon /></button>}
      </div>
      <div class="in">{photo}{children}</div>
    </aside>
  );
}

// --- Chips ---

export interface ChipProps { name: string; count?: number | string; color?: string; on: boolean; onClick(): void; label?: string }
export const Chip = ({ name, count, color, on, onClick, label }: ChipProps) => (
  <button type="button" aria-pressed={on} aria-label={label} onClick={onClick}>{color && <span class="dot" style={{ background: color }} />}{name}{count !== undefined && <span class="n"> {typeof count === "number" ? count.toLocaleString("en-US") : count}</span>}</button>
);
/** A row of choices. `small` is for the ones that depend on a choice above. */
export const Chips = ({ label, small = false, children }: { label: string; small?: boolean; children: ComponentChildren }) => (
  <div class={`chips${small ? " small" : ""}`} role="group" aria-label={label}>{children}</div>
);
