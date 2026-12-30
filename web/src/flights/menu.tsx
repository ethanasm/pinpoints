// The Airline, From and Hotel chain menus. Each picks one thing.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { fold } from "../../../shared/text.ts";
import { Dialog } from "../dialog.tsx";
import { chainName } from "../filter.ts";
import { DownIcon, SearchIcon, TickIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { getState } from "../store.ts";
import { nearOf, type Net } from "./net.ts";
import { destinationsFrom, getFlights, go, setFlights, tweak, type FlightState } from "./store.ts";

export function Drop({ menu, text, on }: { menu: FlightState["menu"]; text: string; on: boolean }) {
  const open = getFlights().menu === menu;
  return <button type="button" class={on || open ? "drop on" : "drop"} aria-haspopup="dialog" aria-expanded={open} onClick={() => setFlights({ menu, finding: false, query: "" })}><span>{text}</span><DownIcon /></button>;
}

interface Choice { key: string; name: string; count: number; before?: ComponentChildren }

export function Menu({ net }: { net: Net }) {
  const { menu, view } = getFlights();
  const { phone } = getState();
  const [query, setQuery] = useState("");
  const close = () => setFlights({ menu: "" });
  const from = net.spot(view.from);
  const to = net.spot(view.to);

  let title = "Airlines";
  let any = "All airlines";
  let now: string = view.airline;
  let choices: Choice[];
  let choose = (key: string) => go({ airline: key, by: "place" });
  if (menu === "chain") {
    [title, any, now] = ["Hotel chains near the airport", "Any hotel chain", view.chain];
    const places = to ? to.airports : from ? destinationsFrom(net, from, view.airline).map((d) => d.to) : net.whole(view.airline).airports.map((a) => a.airport);
    choices = CHAINS.map((c) => ({ key: c.id, name: c.name, count: to ? Math.max(...places.map((a) => nearOf(a, c.id))) : places.filter((a) => nearOf(a, c.id)).length, before: <Swatch chain={c.id} /> }));
    choose = (key) => { tweak({ chain: key as ChainId | "" }); close(); };
  } else if (menu === "from") {
    [title, any, now] = [`Where ${net.airlines.get(view.airline)?.name ?? "it"} flies from`, "From anywhere", view.from];
    choices = net.whole(view.airline).airports.filter((a) => a.places).map(({ airport, places }) => ({ key: airport.code, name: `${airport.label} ${airport.code}`, count: places }));
    choose = (key) => go({ from: key });
  } else {
    choices = from && to
      ? [...new Set(net.between(from, to).flatMap((p) => p.legs.map((l) => l.airline)))].map((a) => ({ key: a.code, name: a.name, count: net.between(from, to, a.code).reduce((n, p) => n + p.n, 0) }))
      : from ? net.airlinesFrom(from).map(({ airline, places }) => ({ key: airline.code, name: airline.name, count: places })) : [];
  }
  const asked = fold(query);
  const shown = choices.filter((c) => ` ${fold(c.name)}`.includes(` ${asked}`));
  const option = ({ key, name, count, before }: Choice, bold = false) => (
    <button type="button" class="option" role="radio" key={key} aria-checked={now === key} disabled={!!key && menu === "chain" && !count && now !== key} onClick={() => choose(key)}>
      <span class="box round"><TickIcon /></span>{before}<span class={bold ? "name bold" : "name"}>{name}</span>{!!key && <span class="sub">{count.toLocaleString("en-US")}</span>}
    </button>
  );
  const unit = menu === "chain" ? (to ? `Hotels within 40 miles of ${to.label}` : "Number of places with that chain within 40 miles of the airport") : from && to ? "Flights a week" : from ? `Destinations from ${from.label}` : "Destinations from each";
  return (
    <Dialog label={title} class={`menu at-${menu === "chain" ? "brand" : "chain"}`} onClose={close}>
      {phone && <h2 tabIndex={-1} autofocus>{title}</h2>}
      {choices.length > 9 && <div class="field small"><SearchIcon /><input type="text" autocomplete="off" spellcheck={false} aria-label={menu === "from" ? "Search airports" : "Search airlines"} placeholder={menu === "from" ? "Search airports" : "Search airlines"} value={query} onInput={(event) => setQuery(event.currentTarget.value)} /></div>}
      <p class="hint">{unit}</p>
      <div class="options" role="radiogroup" aria-label={title}>
        {!asked && option({ key: "", name: any, count: 0 }, true)}
        {shown.map((c) => option(c))}
        {!!asked && !shown.length && <p class="say" role="status">Nothing here called “{query.trim()}”.</p>}
      </div>
    </Dialog>
  );
}

export const chainText = (chain: ChainId | "") => (chain ? chainName(chain) : "Any hotel chain");
