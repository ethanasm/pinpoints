// The one search box: hotels, flights and trains. Its list hangs below it, or covers a phone. Driven by the keyboard or by taps.
import { useLayoutEffect, useRef } from "preact/hooks";
import { BedIcon, CityIcon, CloseIcon, PlaneIcon, RouteIcon, SearchIcon, TrainIcon } from "../icons.tsx";
import { mark } from "../search.ts";
import { getState, openSearch, set, shutSearch } from "../store.ts";
import type { Side } from "../url.ts";
import { groups, wakeSearch, type Group, type Kind } from "./finds.ts";

const ICON: Record<Kind, () => preact.JSX.Element> = { place: BedIcon, airport: PlaneIcon, airline: PlaneIcon, route: RouteIcon, city: CityIcon, station: TrainIcon, train: TrainIcon, company: TrainIcon, missing: CityIcon };
const NAME: Record<Side, string> = { explore: "Explore from here", hotels: "Hotels", flights: "Flights", trains: "Trains", saved: "Saved" };
/** What each side needs before it can find anything. Explore goes by the flights. */
const DATA: Record<Side, string> = { explore: "flights", hotels: "places", flights: "flights", trains: "trains", saved: "saved list" };
const HINT = "Place, airport, airline or train";

function onKeyDown(event: KeyboardEvent): void {
  const { finding, query, row } = getState();
  if (event.isComposing) return;
  // Typing will search the new query on input. Only navigation needs the current results.
  const found = event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter"
    ? groups().flatMap((g) => g.found) : [];
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const count = found.length;
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = !finding || row < 0 ? (step > 0 ? 0 : count - 1) : (row + step + count) % (count || 1);
    set({ finding: true, menu: "", row: count ? next : -1 });
    document.getElementById(`hit-${next}`)?.scrollIntoView({ block: "nearest" });
  } else if (event.key === "Enter") {
    const hit = found[Math.max(0, row)];
    if (finding && hit && (query.trim() || row >= 0)) {
      event.preventDefault();
      (event.currentTarget as HTMLElement).blur();
      hit.go();
    }
  }
}

function Marked({ text, query }: { text: string; query: string }) {
  const [before, hit, after] = mark(text, query);
  return <>{before}{hit && <mark>{hit}</mark>}{after}</>;
}

/** The list under the box. It ends inside the window, however low the box is, so that its last rows can be reached. */
function Drop({ all }: { all: Group[] }) {
  const drop = useRef<HTMLDivElement>(null);
  const { phone } = getState();
  useLayoutEffect(() => {
    const el = drop.current!;
    el.style.maxHeight = phone ? "" : `${Math.max(140, Math.min(520, window.innerHeight - el.parentElement!.getBoundingClientRect().bottom - 26))}px`;
  });
  return <div class="drop" ref={drop}><Answers all={all} /></div>;
}

function Answers({ all }: { all: Group[] }) {
  const { query, row } = getState();
  const typed = query.trim();
  // Only the last name typed is marked: "tok" in "sfo to tok".
  const word = /\s(?:to\s+|[-–—→>/]\s*)(.+)$/i.exec(` ${typed}`)?.[1] ?? typed;
  const waiting = all.filter((g) => g.status === "loading");
  let n = 0;
  return (
    <>
      <div id="hits" role="listbox" aria-label="Results">
        {all.map((g) => !!g.found.length && (
          <div role="group" key={g.side} aria-label={typed ? NAME[g.side] : "To start with"}>
            <p class="hint" aria-hidden="true">{typed ? NAME[g.side] : "To start with"}</p>
            {g.found.map((hit) => {
              const i = n++;
              const Icon = ICON[hit.kind];
              return (
                <button type="button" class={i === row ? "hit on" : "hit"} id={`hit-${i}`} key={hit.title + hit.sub} role="option" tabIndex={-1} aria-selected={i === row}
                  // Keeps the focus, and a phone's keyboard, in the text field.
                  onMouseDown={(event) => event.preventDefault()} onClick={() => { document.getElementById("find")?.blur(); hit.go(); }}>
                  <span class="ico"><Icon /></span>
                  <span class="two"><b><Marked text={hit.title} query={word} /></b><span class="sub"><Marked text={hit.sub} query={word} /></span></span>
                  <span class="sub">{hit.right}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {!!typed && !n && !waiting.length && <p class="say" role="status"><b>We couldn't find “{typed}”.</b><br />Check the spelling, or try a larger area, an airport code such as SFO, or a route such as Paris to Milan.</p>}
      {waiting.map((g) => (typed || !n) && <p class="say" role="status" key={g.side}>Loading {DATA[g.side]}…</p>)}
      {all.filter((g) => g.status === "failed").map((g) => <div class="say" role="status" key={g.side}><p>We couldn't load the {g.side === "hotels" ? "list of places" : DATA[g.side]}.</p><button type="button" class="quiet" onClick={g.retry}>Try again</button></div>)}
    </>
  );
}

/** `said` is what's on show, in the field until someone types. The start screen's is `big`, and its list waits for a letter. */
export function Find({ said = "", big = false, children }: { said?: string; big?: boolean; children?: preact.ComponentChildren }) {
  const { finding, query, row, phone, adding, side } = getState();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** Shut with a key, the focus goes back to the field. It opens again only when something is typed or the field is pressed. */
  const shutByKey = () => { input.current?.focus(); shutSearch(); input.current?.select(); };
  useLayoutEffect(() => {
    if (!finding) return;
    // From a button elsewhere, such as "Add a place".
    if (document.activeElement !== input.current) input.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) { input.current?.blur(); shutSearch(); }
    };
    // Tab can leave it, also by way of the browser's own buttons, and on a phone it would hide what has the focus.
    // The way home stands in the box without being part of the search.
    const left = (event: FocusEvent) => { const at = event.target as Element; if (!box.current?.contains(at) || at.closest(".home")) shutSearch(); };
    // Heard from the whole page, which has the focus after a button in the list is gone.
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.isComposing) { event.preventDefault(); shutByKey(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", left);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("focusin", left); document.removeEventListener("keydown", escape); };
  }, [finding]);
  const open = finding && (phone || !big || !!query.trim() || row >= 0);
  // Reuse the exact rows we render, including while each side loads independently.
  const all = open ? groups() : [];
  const active = row >= 0 && row < all.reduce((count, group) => count + group.found.length, 0);
  return (
    <div class={`find${big ? " big" : ""}${open ? " open" : ""}`} ref={box}>
      <div class="box" onClick={(event) => { if (event.target === event.currentTarget) input.current?.focus(); }}>
        {(big || (finding && phone)) ? <SearchIcon /> : children}
        <input ref={input} id="find" type="text" role="combobox" autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="search" aria-label="Search hotels, flights and trains" aria-autocomplete="list"
          aria-expanded={open} aria-controls={open ? "hits" : undefined} aria-activedescendant={active ? `hit-${row}` : undefined} placeholder={adding ? (side === "explore" ? "Add a second city or airport" : "Add another place") : finding && said ? said : HINT} value={finding ? query : said}
          onFocus={() => { if (!getState().finding) openSearch(); }} onClick={() => { if (!getState().finding) openSearch(); }}
          onInput={(event) => { wakeSearch(); set({ query: event.currentTarget.value, finding: true, menu: "", row: event.currentTarget.value.trim() ? 0 : -1 }); }} onKeyDown={onKeyDown} />
        {finding && (phone || !!query) && <button type="button" class="round" aria-label="Close search" onMouseDown={(event) => event.preventDefault()} 
          // By key and not by a click without a pointer, which a screen reader makes too: a phone would show its keyboard.
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); shutByKey(); } }} onClick={() => { input.current?.blur(); shutSearch(); }}><CloseIcon /></button>}
      </div>
      {open && <Drop all={all} />}
    </div>
  );
}
