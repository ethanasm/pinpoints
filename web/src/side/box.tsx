// The one search box of the Flights and Trains sides. Each side says what it offers and what a pick does.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { Dialog } from "../dialog.tsx";
import { CloseIcon, SearchIcon } from "../icons.tsx";
import { mark } from "../search.ts";
import { getState } from "../store.ts";

/** One line of what it offers. */
export interface Offer {
  kind: string;
  title: string;
  sub: string;
  right: string;
}

export interface Box<T extends Offer> {
  /** The id of its text field. */
  id: string;
  /** "Search for an airline, airport or route". */
  label: string;
  /** What the phone's search screen is called. */
  screen: string;
  /** "Airlines, airports and routes". */
  list: string;
  /** What the empty field says. */
  hint: string;
  /** Whether something is picked already. */
  picked: boolean;
  /** Over what is offered before anything is typed. */
  before: string;
  /** What to try when nothing is found. */
  advice: string;
  /** "flights". */
  what: string;
  net: "ready" | "loading" | "failed";
  finding: boolean;
  query: string;
  row: number;
  offers(): T[];
  icon(kind: T["kind"]): ComponentChildren;
  /** What's picked, as chips. */
  chips: ComponentChildren;
  set(patch: { finding?: boolean; query?: string; row?: number; menu?: "" }): void;
  shut(): void;
  pick(offer: T): void;
  /** Takes away the last thing picked. */
  undo(): void;
  retry(): void;
}

function onKeyDown<T extends Offer>(event: KeyboardEvent, box: Box<T>): void {
  const { finding, query, row } = box;
  if (event.isComposing) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const count = box.offers().length;
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = !finding || row < 0 ? (step > 0 ? 0 : count - 1) : (row + step + count) % (count || 1);
    box.set({ finding: true, menu: "", row: count ? next : -1 });
    document.getElementById(`hit-${next}`)?.scrollIntoView({ block: "nearest" });
  } else if (event.key === "Enter") {
    const hit = box.offers()[Math.max(0, row)];
    if (finding && hit && (query.trim() || row >= 0)) {
      event.preventDefault();
      box.pick(hit);
    }
  } else if (event.key === "Escape" && finding) {
    event.preventDefault();
    box.shut();
  } else if (event.key === "Tab" && finding && !getState().phone) box.shut();
  else if (event.key === "Backspace" && !event.repeat && !query && box.picked && !getState().phone) box.undo();
}

function Input<T extends Offer>({ box, open, focus = false }: { box: Box<T>; open: boolean; focus?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (focus) ref.current?.focus();
  }, []);
  return (
    <input ref={ref} id={box.id} type="text" role="combobox" autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="search" aria-label={box.label} aria-autocomplete="list"
      aria-expanded={open} aria-controls="hits" aria-activedescendant={open && box.row >= 0 ? `hit-${box.row}` : undefined} placeholder={box.hint} value={box.query}
      onInput={(event) => box.set({ query: event.currentTarget.value, finding: true, menu: "", row: event.currentTarget.value.trim() ? 0 : -1 })}
      onKeyDown={(event) => onKeyDown(event, box)} onClick={() => box.set({ finding: true, menu: "" })} />
  );
}

export function Chip({ name, code, short, onDrop }: { name: string; code?: string; short?: string; onDrop: () => void }) {
  return <span class="chip"><span class="cut"><span class="long">{name}</span>{code && <> <i>{code}</i></>}{short && <b class="short">{short}</b>}</span><button type="button" aria-label={`Remove ${name}`} onClick={onDrop}><CloseIcon size={11} /></button></span>;
}

function Marked({ text, query }: { text: string; query: string }) {
  const [before, hit, after] = mark(text, query);
  return <>{before}{hit && <mark>{hit}</mark>}{after}</>;
}

function Hits<T extends Offer>({ box }: { box: Box<T> }) {
  if (box.net === "loading") return <p class="say" role="status">Loading {box.what}…</p>;
  if (box.net === "failed") return <div class="say" role="status"><p>We couldn't load the {box.what}.</p><button type="button" class="quiet" onClick={() => box.retry()}>Try again</button></div>;
  const found = box.offers();
  const asked = box.query.trim();
  // Only the last name typed is marked: "tok" in "sfo to tok".
  const word = /\s(?:to\s+|[-–—→>/]\s*)(.+)$/i.exec(` ${asked}`)?.[1] ?? asked;
  return (
    <>
      {!asked && !!found.length && <p class="hint">{box.before}</p>}
      <div id="hits" role="listbox" aria-label={box.list}>
        {found.map((hit, i) => (
          <button type="button" class={i === box.row ? "place on" : "place"} id={`hit-${i}`} key={hit.title + hit.sub} role="option" tabIndex={-1} aria-selected={i === box.row}
            // Keeps the focus, and a phone's keyboard, in the text field.
            onMouseDown={(event) => event.preventDefault()} onClick={() => box.pick(hit)}>
            {box.icon(hit.kind)}
            <span class="two"><span class="name"><Marked text={hit.title} query={word} /></span><span class="sub">{hit.sub}</span></span>
            <span class="sub">{hit.right}</span>
          </button>
        ))}
      </div>
      {!!asked && !found.length && <p class="say" role="status"><b>We couldn't find “{asked}”.</b><br />{box.advice}</p>}
    </>
  );
}

/** The box with its list hanging below, for wide screens. */
export function FinderBox<T extends Offer>({ box }: { box: Box<T> }) {
  const { finding, query, row, net, picked } = box;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!finding) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) box.shut();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [finding]);
  // The start screen shows the examples itself, so its list waits for a letter.
  const open = finding && (!!query.trim() || row >= 0 || picked) && (net !== "loading" || !!query.trim());
  return (
    <div class="finder" ref={ref}>
      <div class="field" onClick={(event) => { if (event.target === event.currentTarget) document.getElementById(box.id)?.focus(); }}><SearchIcon />{box.chips}<Input box={box} open={open} /></div>
      {open && <div class="pop list"><Hits box={box} /></div>}
    </div>
  );
}

/** The phone's search, over the whole screen. */
export function FinderScreen<T extends Offer>({ box }: { box: Box<T> }) {
  return (
    <Dialog label={box.screen} class="find" onClose={() => box.shut()}>
      <div class="bar"><div class="field"><SearchIcon /><Input box={box} open focus /></div><button type="button" class="text" onClick={() => box.shut()}>Cancel</button></div>
      {box.picked && <div class="chips">{box.chips}</div>}
      <div class="list"><Hits box={box} /></div>
    </Dialog>
  );
}
