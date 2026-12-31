// The frame every screen stands in: the map to every edge, and on top of it either the start screen or a panel with a card.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { BRAND, GROUND } from "../../../shared/look.ts";
import type { Ground } from "../basemap.ts";
import { BedIcon, CloseIcon, Mark, MinusIcon, MoonIcon, NextIcon, PlaneIcon, PlusIcon, PreviousIcon, SunIcon, TrainIcon } from "../icons.tsx";
import type { Cover } from "../stage/camera.ts";
import { StageView, withStage } from "../stage/view.tsx";
import { getState, HAS_FLIGHTS, HAS_TRAINS, set, setTheme, switchTo, takesFocus, type Sheet } from "../store.ts";
import type { Side } from "../url.ts";
import { FootNote } from "../about.tsx";
import { AccountButton } from "./account.tsx";
import { Find } from "./find.tsx";
import { coverOf, navHeight, sheetHeight, startGlobe, widths, type Size } from "./layout.ts";

function measure(): Size {
  const style = getComputedStyle(document.documentElement);
  const safe = (edge: string) => parseFloat(style.getPropertyValue(`--safe-${edge}`)) || 0;
  return { width: window.innerWidth, height: window.innerHeight, safe: { top: safe("top"), right: safe("right"), bottom: safe("bottom"), left: safe("left") } };
}
/** The window's size, drawn again when it changes. */
function useSize(): Size {
  const [size, setSize] = useState(measure);
  useLayoutEffect(() => {
    const again = () => setSize(measure());
    again();
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);
  return size;
}

/** What the map is for: its colours, the credit for what is drawn on it, and its name. */
export interface MapLook { ground: Ground; credit: string; label: string }

const px = (vars: Record<string, number>) => Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, `${Math.round(value)}px`]));

function Frame({ size, cover, look, start, clear = {}, children }: { size: Size; cover: Cover; look: MapLook; start: boolean; clear?: Partial<Cover>; children: ComponentChildren }) {
  const { phone } = getState();
  const { panel, card } = widths(size);
  // The browser's own bars, in the colour of what is under them.
  useLayoutEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute("content", start || look.ground === "night" ? BRAND.teal : GROUND[look.ground].water); }, [start, look.ground]);
  return (
    <div class={`shell ${phone ? "phone" : "wide"}${start ? " starting" : ""}`} data-ground={look.ground}
      style={px({ "--panel-w": panel, "--card-w": card, "--nav": navHeight(size), "--cover-l": start ? 0 : cover.left, "--cover-r": start ? size.safe.right : cover.right, "--cover-b": start ? (phone ? navHeight(size) : 0) : cover.bottom })}>
      <StageView {...look} cover={{ top: cover.top + (clear.top ?? 0), right: cover.right + (clear.right ?? 0), bottom: cover.bottom + (clear.bottom ?? 0), left: cover.left + (clear.left ?? 0) }} quiet={start} />
      {children}
    </div>
  );
}

// --- Hotels, Flights or Trains ---

/** Set while switching: the button pressed is drawn again on the other side, and should keep the focus. */
let pressed = false;
const SIDES: [Side, string, () => preact.JSX.Element, boolean][] = [["hotels", "Hotels", BedIcon, true], ["flights", "Flights", PlaneIcon, HAS_FLIGHTS], ["trains", "Trains", TrainIcon, HAS_TRAINS]];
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
      {SIDES.map(([to, name, Icon, has]) => has && <button type="button" key={to} aria-pressed={side === to} onClick={() => { pressed = side !== to; switchTo(to); }}><Icon /><span>{name}</span></button>)}
    </div>
  );
}

// --- The start screen ---

export interface Try { name: string; note?: string; go(): void }

/** `over` is the point the globe is seen from above. What a side draws on the globe is its own. */
export function Start({ title, lead, tries, over: [lon, lat], spin = false, lost, look, credit, children }: {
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
  const size = useSize();
  const { cover, radius } = startGlobe(size, phone);
  const first = useRef(true);
  // A phone sees only the top of the globe.
  useEffect(() => withStage((stage) => { stage.globe(lon, lat - (phone ? 24 : 0), radius, { spin, jump: first.current && stage.map.getZoom() === 1.5 }); first.current = false; }), [lon, lat, phone, size.width, size.height]);
  return (
    <Frame size={size} cover={cover} look={{ ...look, ground: "night" }} start>
      <div class="halo" aria-hidden="true" style={{ "--r": `${Math.round(radius)}px`, "--x": `${Math.round((size.width + cover.left) / 2)}px`, "--y": `${Math.round((size.height + cover.top) / 2)}px` }} />
      <main class="start">
        <p class="word"><Mark size={phone ? 34 : 42} />Pinpoints</p>
        <AccountButton />
        <div class="hero">
          <h1>{title}</h1>
          <p class="lead">{lead}</p>
          {!phone && <SideTabs />}
          <Find big />
          {lost && <p class="lost" role="status">{lost}</p>}
          {children}
          {!!tries.length && <div class="tries" role="group" aria-label="To start with">{tries.map((t) => <button type="button" key={t.name} onClick={t.go}>{t.name}{t.note && <span> {t.note}</span>}</button>)}</div>}
        </div>
        <div class="foots"><FootNote />{credit}
          {/* A phone's map has no room for them there. */}
          {phone && <p>Maps <a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></p>}</div>
      </main>
      {phone && <SideTabs nav />}
    </Frame>
  );
}

// --- The sheet that a phone's list and card stand on ---

function useSheet(size: Size, card: boolean) {
  const { sheet, phone } = getState();
  const [live, setLive] = useState<number | null>(null);
  const grip = useRef<{ y: number; from: number; moved: boolean } | null>(null);
  const height = live ?? sheetHeight(sheet, size, card);
  const at = (s: Sheet) => sheetHeight(s, size, card);
  const next = (): Sheet => (sheet === "full" ? "half" : "full");
  if (!phone) return { style: undefined, grab: null, live: false };
  const grab = (
    <button type="button" class="grab" aria-label={sheet === "full" ? "Show the map" : "Show more of the list"} aria-expanded={sheet === "full"}
      onClick={(event) => { if (event.detail === 0) set({ sheet: next() }); }}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); grip.current = { y: event.clientY, from: height, moved: false }; }}
      onPointerMove={(event) => {
        const g = grip.current;
        if (!g) return;
        const by = g.y - event.clientY;
        if (Math.abs(by) > 4) g.moved = true;
        if (g.moved) setLive(Math.max(at("peek") - 20, Math.min(at("full"), g.from + by)));
      }}
      onPointerCancel={() => { grip.current = null; setLive(null); }}
      onPointerUp={() => {
        const g = grip.current;
        grip.current = null;
        if (!g) return;
        setLive(null);
        const sizes: Sheet[] = ["peek", "half", "full"];
        set({ sheet: g.moved ? sizes.sort((a, b) => Math.abs(at(a) - height) - Math.abs(at(b) - height))[0]! : next() });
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
  /** Beside the title, such as "Show all". */
  action?: ComponentChildren;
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
  onHome(): void;
}

export function Results({ look, said, title, sub, action, above, chips, children, foot, card, over, clear, about, onHome }: ResultsProps) {
  const { phone, sheet, theme } = getState();
  const size = useSize();
  const list = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { style, grab, live } = useSheet(size, false);
  // Not only when it is about something else: the same place can be searched for again.
  // Picking something on the start screen or a phone takes away what had the focus.
  useLayoutEffect(() => { if (takesFocus("list") && (!document.activeElement || document.activeElement === document.body)) heading.current?.focus(); });
  useLayoutEffect(() => { list.current?.scrollTo(0, 0); }, [about]);
  const home = <button type="button" class="home" aria-label="Pinpoints, start again" onClick={onHome}><Mark size={40} /></button>;
  return (
    <Frame size={size} cover={coverOf(size, phone, sheet, !!card)} look={look} start={false} {...(clear && { clear })}>
      {/* The panel comes first for a keyboard and a screen reader. */}
      <main class="results">
        {phone && <div class="mtop"><Find said={said}>{home}</Find></div>}
        <div class={`panel${live ? " live" : ""}`} style={style} hidden={phone && !!card}>
          {grab}
          {!phone && <div class="bar"><Find said={said}>{home}</Find><SideTabs /></div>}
          {above}
          <div class="title"><div><h1 ref={heading} tabIndex={-1} aria-live="polite">{title}</h1>{sub && <p>{sub}</p>}</div>{action}</div>
          {chips}
          <div class="list" ref={list}>{children}{(phone || size.height <= 620) && <div class="end">{foot ?? <FootNote />}</div>}</div>
          {!phone && size.height > 620 && <div class="end">{foot ?? <FootNote />}</div>}
        </div>
        {card}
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

/** One thing, opened: a hotel or a route. `at` says where it is among the others, "3 of 36". */
export function Card({ label, at, back, photo, onPrevious, onNext, onClose, escape = () => true, what, children }: {
  label: string; at?: string; back?: ComponentChildren; photo?: ComponentChildren;
  onPrevious?: () => void; onNext?: () => void; onClose: () => void;
  /** Whether Escape shuts it just now. */
  escape?: () => boolean;
  /** "hotel", for the names of the buttons. */
  what: string;
  children: ComponentChildren;
}) {
  const size = useSize();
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
  return (
    <aside class={`card${live ? " live" : ""}`} role="region" aria-label={label} style={style} ref={box}>
      {grab}
      <div class="round-row">
        {back}{at && <span class="at">{at}</span>}
        {onPrevious && <button type="button" class="round" aria-label={`Previous ${what}`} onClick={onPrevious}><PreviousIcon /></button>}
        {onNext && <button type="button" class="round" aria-label={`Next ${what}`} onClick={onNext}><NextIcon /></button>}
        <button type="button" class="round" aria-label="Close" onClick={onClose}><CloseIcon /></button>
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
