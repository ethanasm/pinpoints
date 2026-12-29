// The place search: a text field with a list under it, driven by the keyboard or by taps.
import { useLayoutEffect, useRef } from "preact/hooks";
import { CloseIcon, PinIcon, SearchIcon } from "./icons.tsx";
import type { Place } from "./data.ts";
import { mark } from "./search.ts";
import { addPlace, dropPlace, getState, loadPlaces, openSearch, placeOf, set, shutSearch, suggestions } from "./store.ts";
import { fold, searchKey } from "../../shared/text.ts";
import { hotels, placeLine } from "./text.ts";

/** How many chips fit in the field before the rest go behind "+2 more". */
const CHIPS = 3;

function onKeyDown(event: KeyboardEvent): void {
  const { finding, query, row, places } = getState();
  if (event.isComposing) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const count = suggestions().length;
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = !finding || row < 0 ? (step > 0 ? 0 : count - 1) : (row + step + count) % (count || 1);
    set({ finding: true, menu: "", row: count ? next : -1 });
    document.getElementById(`place-${next}`)?.scrollIntoView({ block: "nearest" });
  } else if (event.key === "Enter") {
    const place = suggestions()[Math.max(0, row)];
    if (finding && place && (query.trim() || row >= 0)) {
      event.preventDefault();
      addPlace(place.id);
    }
  } else if (event.key === "Escape" && finding) {
    event.preventDefault();
    shutSearch();
  } else if (event.key === "Tab" && finding && !getState().phone) shutSearch();
  else if (event.key === "Backspace" && !event.repeat && !query && places.length && !getState().phone) dropPlace(places.at(-1)!);
}

export function Input({ hint, open, focus = false }: { hint: string; open: boolean; focus?: boolean }) {
  const { query, row } = getState();
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (focus) ref.current?.focus();
  }, []);
  return (
    <input ref={ref} id="place" type="text" role="combobox" autocomplete="off" autocapitalize="off" spellcheck={false} enterkeyhint="search" aria-label="Search for a place" aria-autocomplete="list"
      aria-expanded={open} aria-controls="places" aria-activedescendant={open && row >= 0 ? `place-${row}` : undefined} placeholder={hint} value={query}
      onInput={(event) => set({ query: event.currentTarget.value, finding: true, menu: "", row: event.currentTarget.value.trim() ? 0 : -1 })}
      onKeyDown={onKeyDown} onClick={() => openSearch()} />
  );
}

export function Chips({ ids }: { ids: string[] }) {
  return ids.map((id) => {
    const name = placeOf(id)?.name ?? "…";
    return (
      <span class="chip" key={id}>{name}<button type="button" aria-label={`Remove ${name}`} onClick={() => dropPlace(id)}><CloseIcon size={11} /></button></span>
    );
  });
}

/** The other name that matched, when nothing on show explains the match ("Santorini" finds Thira). */
function otherName(place: Place, query: string): string {
  const q = searchKey(query);
  const words = q.split(" ");
  if (!q || words.some((word) => ` ${searchKey(`${place.name} ${place.where}`)}`.includes(` ${word}`))) return "";
  return place.alias.find((alias) => ` ${searchKey(alias)}`.includes(` ${words[0]}`) && fold(alias) !== fold(place.name)) ?? "";
}

function Marked({ text, query }: { text: string; query: string }) {
  const [before, hit, after] = mark(text, query);
  return <>{before}{hit && <mark>{hit}</mark>}{after}</>;
}

export function Suggestions() {
  const { data, query, row, places } = getState();
  if (data === "loading") return <p class="say" role="status">Loading places…</p>;
  if (data === "failed") return <div class="say" role="status"><p>We couldn't load the list of places.</p><button type="button" class="quiet" onClick={loadPlaces}>Try again</button></div>;
  const found = suggestions();
  const asked = query.trim();
  return (
    <>
      {!asked && !!found.length && <p class="hint">Places to try</p>}
      <div id="places" role="listbox" aria-label="Places">
        {found.map((place, i) => {
          const other = otherName(place, asked);
          return (
            <button type="button" class={i === row ? "place on" : "place"} id={`place-${i}`} key={place.id} role="option" tabIndex={-1} aria-selected={i === row}
              // Keeps the focus, and a phone's keyboard, in the text field.
              onMouseDown={(event) => event.preventDefault()} onClick={() => addPlace(place.id)}>
              <PinIcon />
              <span class="two">
                <span class="name"><Marked text={place.name} query={asked} /></span>
                <span class="sub">{other ? <>Also called <Marked text={other} query={asked} />. </> : ""}<Marked text={placeLine(place, found)} query={asked} /></span>
              </span>
              <span class="sub">{places.includes(place.id) ? "Added" : hotels(place.count)}</span>
            </button>
          );
        })}
      </div>
      {!!asked && !found.length && <p class="say" role="status"><b>We couldn't find “{asked}”.</b><br />Check the spelling, or try a larger area.</p>}
    </>
  );
}

/** The field with its list hanging below, for wide screens. */
export function Finder({ hint }: { hint: string }) {
  const { places, finding, query, row, data } = getState();
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!finding) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) shutSearch();
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [finding]);
  const start = !places.length;
  const extra = places.length > CHIPS;
  // The start screen already shows the featured places, so its list waits for a letter.
  const open = finding && (!!query.trim() || row >= 0 || !start) && (data !== "loading" || !!query.trim());
  return (
    <div class="finder" ref={box}>
      <div class="field" onClick={(event) => { if (event.target === event.currentTarget) document.getElementById("place")?.focus(); }}>
        <SearchIcon />
        <Chips ids={places.slice(0, CHIPS)} />
        {extra && <button type="button" class="text" onClick={openSearch}>+{places.length - CHIPS} more</button>}
        <Input hint={hint} open={open} />
      </div>
      {open && (
        <div class="pop list">
          {extra && <div class="chips"><Chips ids={places} /></div>}
          <Suggestions />
        </div>
      )}
    </div>
  );
}

