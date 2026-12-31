// The menu of brands.
import { fold } from "../../shared/text.ts";
import { useState } from "preact/hooks";
import { Dialog } from "./dialog.tsx";
import { brandChoices, chainName, matches, toggleBrand, type Choice } from "./filter.ts";
import { CloseIcon, SearchIcon, TickIcon } from "./icons.tsx";
import { Logo, Swatch } from "./logo.tsx";
import { allHotels, countIn, getState, placeOf, set, setFilters } from "./store.ts";
import { hotels, inside } from "./text.ts";

export const brandName = (key: string) => key.slice(key.indexOf("/") + 1);

function Option({ choice, bold = false, onToggle }: { choice: Choice; bold?: boolean; onToggle: () => void }) {
  return (
    <button type="button" class="option" role="checkbox" aria-checked={choice.on} disabled={!choice.count && !choice.on} onClick={onToggle}>
      <span class="box"><TickIcon /></span>
      <span class={bold ? "name bold" : "name"}>{choice.name}</span>
      <span class="sub">{choice.count.toLocaleString("en-US")}</span>
    </button>
  );
}

export function Menu() {
  const { filters, phone, hotels: lists, places } = getState();
  const [query, setQuery] = useState("");
  const all = allHotels();
  const asked = fold(query);
  const says = (name: string) => ` ${fold(name)}`.includes(` ${asked}`);
  const close = () => set({ menu: "" });
  const total = all.filter((h) => matches(h, filters)).length;
  const having = places.filter((id) => countIn(id));
  const where = places.length < 2 ? "" : having.length === 1 ? ` in ${inside(placeOf(having[0]!)!.name)}` : ` in ${having.length} places`;
  const loading = places.some((id) => !lists[id] || lists[id] === "loading");
  // Typing a chain's name lists all its brands.
  const rows = brandChoices(all, filters).map((g) => ({ ...g, choices: g.choices.filter((c) => says(c.name) || says(chainName(g.chain))) })).filter((g) => g.choices.length);
  const every: Choice = { key: "", name: "All brands", count: all.filter((h) => !filters.chains.size || filters.chains.has(h.chain)).length, on: !filters.brands.size };

  return (
    <Dialog label="Brands" class={phone ? "menu up" : "menu"} hangs={!phone} onClose={close}>
      {/* On a phone the title takes the focus, so the keyboard doesn't cover the choices. */}
      {phone && <div class="head"><h2 tabIndex={-1} autofocus>Brands</h2><button type="button" class="shut" aria-label="Close" onClick={close}><CloseIcon /></button></div>}
      <div class="field">
        <SearchIcon />
        <input type="text" autocomplete="off" spellcheck={false} aria-label="Search brands" placeholder="Search brands" value={query} onInput={(event) => setQuery(event.currentTarget.value)} />
      </div>
      {/* On a tablet, or a phone on its side, the list does. */}
      <div class="options" role="group" aria-label="Brands" {...(!phone && window.matchMedia("(pointer: coarse)").matches && { tabIndex: -1, autofocus: true })}>
        {!asked && <Option choice={every} bold onToggle={() => setFilters({ ...filters, brands: new Set() })} />}
        {rows.map((g) => (
          <div key={g.chain} role="group" aria-label={chainName(g.chain)}>
            <h3><Swatch chain={g.chain} /><Logo chain={g.chain} />{chainName(g.chain)}</h3>
            {g.choices.map((c) => <Option key={c.key} choice={c} onToggle={() => setFilters(toggleBrand(filters, c.key))} />)}
          </div>
        ))}
        {!!asked && !rows.length && <p class="say" role="status">Nothing here called “{query.trim()}”.</p>}
      </div>
      <div class="done"><button type="button" class="solid" onClick={close}>{loading ? "Done" : total ? `Show ${hotels(total)}${where}` : "No hotels match"}</button></div>
    </Dialog>
  );
}
