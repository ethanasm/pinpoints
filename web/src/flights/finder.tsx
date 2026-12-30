// The one search box: an airline, an airport or a route.
import { useLayoutEffect, useRef } from "preact/hooks";
import { Dialog } from "../dialog.tsx";
import { CloseIcon, PinIcon, PlaneIcon, RouteIcon, SearchIcon, SwapIcon } from "../icons.tsx";
import { mark } from "../search.ts";
import { getState } from "../store.ts";
import { Net } from "./net.ts";
import type { Hit } from "./search.ts";
import { getFlights, go, loadFlights, offers, openFind, setFlights, shutFind } from "./store.ts";
import { START } from "./view.ts";

export const HINT = "Airline, airport or route";
export const KindIcon = ({ kind }: { kind: Hit["kind"] }) => (kind === "airline" ? <PlaneIcon /> : kind === "airport" ? <PinIcon /> : <RouteIcon />);

const isEmpty = () => { const { view } = getFlights(); return !view.from && !view.airline; };
const pick = (hit: Hit) => go(hit.go);

function onKeyDown(event: KeyboardEvent): void {
  const { finding, query, row, view } = getFlights();
  if (event.isComposing) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const count = offers().length;
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = !finding || row < 0 ? (step > 0 ? 0 : count - 1) : (row + step + count) % (count || 1);
    setFlights({ finding: true, menu: "", row: count ? next : -1 });
    document.getElementById(`hit-${next}`)?.scrollIntoView({ block: "nearest" });
  } else if (event.key === "Enter") {
    const hit = offers()[Math.max(0, row)];
    if (finding && hit && (query.trim() || row >= 0)) {
      event.preventDefault();
      pick(hit);
    }
  } else if (event.key === "Escape" && finding) {
    event.preventDefault();
    shutFind();
  } else if (event.key === "Tab" && finding && !getState().phone) shutFind();
  else if (event.key === "Backspace" && !event.repeat && !query && !isEmpty() && !getState().phone) go(view.to ? { to: "" } : view.airline ? { airline: "" } : START);
}

function Input({ open, focus = false }: { open: boolean; focus?: boolean }) {
  const { query, row, view } = getFlights();
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (focus) ref.current?.focus();
  }, []);
  return (
    <input ref={ref} id="fly" type="text" role="combobox" autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="search" aria-label="Search for an airline, airport or route" aria-autocomplete="list"
      aria-expanded={open} aria-controls="hits" aria-activedescendant={open && row >= 0 ? `hit-${row}` : undefined} placeholder={view.to ? "" : view.from ? "Add a destination" : HINT} value={query}
      onInput={(event) => setFlights({ query: event.currentTarget.value, finding: true, menu: "", row: event.currentTarget.value.trim() ? 0 : -1 })}
      onKeyDown={onKeyDown} onClick={openFind} />
  );
}

function Chip({ name, code, short, onDrop }: { name: string; code?: string; short?: string; onDrop: () => void }) {
  return <span class="chip"><span class="cut"><span class="long">{name}</span>{code && <> <i>{code}</i></>}{short && <b class="short">{short}</b>}</span><button type="button" aria-label={`Remove ${name}`} onClick={onDrop}><CloseIcon size={11} /></button></span>;
}

function Chips() {
  const { net, view } = getFlights();
  if (!(net instanceof Net)) return null;
  const [from, to, airline] = [net.spot(view.from), net.spot(view.to), net.airlines.get(view.airline)];
  const code = (spot: typeof from) => (spot!.airports.length > 1 ? "all" : spot!.code);
  return (
    <>
      {from && <Chip name={from.label} code={code(from)} short={from.code} onDrop={() => go(to ? { from: view.to, to: "" } : view.airline ? { from: "" } : START)} />}
      {from && to && <button type="button" class="swap" aria-label="Swap direction" onClick={() => go({ from: view.to, to: view.from })}><SwapIcon /></button>}
      {to && <Chip name={to.label} code={code(to)} short={to.code} onDrop={() => go({ to: "" })} />}
      {!from && airline && <Chip name={airline.name} onDrop={() => go(START)} />}
    </>
  );
}

function Marked({ text, query }: { text: string; query: string }) {
  const [before, hit, after] = mark(text, query);
  return <>{before}{hit && <mark>{hit}</mark>}{after}</>;
}

function Hits() {
  const { net, query, row, view } = getFlights();
  if (net === "loading") return <p class="say" role="status">Loading flights…</p>;
  if (net === "failed") return <div class="say" role="status"><p>We couldn't load the flights.</p><button type="button" class="quiet" onClick={loadFlights}>Try again</button></div>;
  const found = offers();
  const asked = query.trim();
  // Only the last name typed is marked: "tok" in "sfo to tok".
  const word = /\s(?:to\s+|[-–—→>/]\s*)(.+)$/i.exec(` ${asked}`)?.[1] ?? asked;
  return (
    <>
      {!asked && !!found.length && <p class="hint">{view.from ? `Busiest routes from ${net.spot(view.from)?.label ?? "here"}` : "For example"}</p>}
      <div id="hits" role="listbox" aria-label="Airlines, airports and routes">
        {found.map((hit, i) => (
          <button type="button" class={i === row ? "place on" : "place"} id={`hit-${i}`} key={hit.title + hit.sub} role="option" tabIndex={-1} aria-selected={i === row}
            // Keeps the focus, and a phone's keyboard, in the text field.
            onMouseDown={(event) => event.preventDefault()} onClick={() => pick(hit)}>
            <KindIcon kind={hit.kind} />
            <span class="two"><span class="name"><Marked text={hit.title} query={word} /></span><span class="sub">{hit.sub}</span></span>
            <span class="sub">{hit.right}</span>
          </button>
        ))}
      </div>
      {!!asked && !found.length && <p class="say" role="status"><b>We couldn't find “{asked}”.</b><br />Try a city, an airport code such as SFO, or a route such as SFO to Tokyo.</p>}
    </>
  );
}

/** The box with its list hanging below, for wide screens. */
export function Finder() {
  const { finding, query, row, net } = getFlights();
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!finding) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) shutFind();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [finding]);
  // The start screen shows the examples itself, so its list waits for a letter.
  const open = finding && (!!query.trim() || row >= 0 || !isEmpty()) && (net !== "loading" || !!query.trim());
  return (
    <div class="finder" ref={box}>
      <div class="field" onClick={(event) => { if (event.target === event.currentTarget) document.getElementById("fly")?.focus(); }}><SearchIcon /><Chips /><Input open={open} /></div>
      {open && <div class="pop list"><Hits /></div>}
    </div>
  );
}

/** The phone's search, over the whole screen. */
export function FindScreen() {
  return (
    <Dialog label="Search flights" class="find" onClose={shutFind}>
      <div class="bar"><div class="field"><SearchIcon /><Input open focus /></div><button type="button" class="text" onClick={shutFind}>Cancel</button></div>
      {!isEmpty() && <div class="chips"><Chips /></div>}
      <div class="list"><Hits /></div>
    </Dialog>
  );
}
