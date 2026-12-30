// The Airline, From and Hotel chain menus, and the chips that open them.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { chainName } from "../filter.ts";
import { DownIcon } from "../icons.tsx";
import { Swatch } from "../logo.tsx";
import { PickMenu, type Choice } from "../side/menu.tsx";
import { nearOf, type Net } from "./net.ts";
import { destinationsFrom, getFlights, go, setFlights, tweak, type FlightState } from "./store.ts";

/** A chip that opens a menu. */
export const Drop = ({ menu, text, on = false }: { menu: FlightState["menu"]; text: string; on?: boolean }) => (
  <button type="button" class={on ? "on" : ""} aria-haspopup="dialog" aria-expanded={getFlights().menu === menu} onClick={() => setFlights({ menu })}>{text}<DownIcon /></button>
);
export const ChainDrop = () => { const { chain } = getFlights().view; return <Drop menu="chain" text={chain ? chainName(chain) : "Any hotel chain"} on={!!chain} />; };

/** Another airline from the same airport. A route that is open stays only if it flies that too. */
export function pickAirline(net: Net, code: string): void {
  const { view } = getFlights();
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  go({ airline: code, by: "place", ...(code && from && to && !net.between(from, to, code).length && { to: "" }) });
}

export function Menu({ net }: { net: Net }) {
  const { menu, view } = getFlights();
  const onClose = () => setFlights({ menu: "" });
  const from = net.spot(view.from);
  if (menu === "chain") {
    const places = from ? destinationsFrom(net, from, view.airline).map((d) => d.to) : net.whole(view.airline).airports.map((a) => a.airport);
    const choices = CHAINS.map((c): Choice => {
      const count = places.filter((a) => nearOf(a, c.id)).length;
      return { key: c.id, name: c.name, count, off: !count, before: <Swatch chain={c.id} /> };
    });
    return <PickMenu title="Hotel chains near the airport" any="Any hotel chain" find="" right now={view.chain} choices={choices} onClose={onClose} onChoose={(key) => { tweak({ chain: key as ChainId | "" }); onClose(); }}
      unit="Number of places with that chain within 40 miles of the airport" />;
  }
  if (menu === "from") {
    const choices = net.whole(view.airline).airports.filter((a) => a.places).map(({ airport, places }) => ({ key: airport.code, name: `${airport.label} ${airport.code}`, count: places }));
    return <PickMenu title={`Where ${net.airlines.get(view.airline)?.name ?? "it"} flies from`} any="From anywhere" find="Search airports" now={view.from} choices={choices} onClose={onClose} onChoose={(key) => go({ from: key })} unit="Destinations from each" />;
  }
  const choices = from ? net.airlinesFrom(from).map(({ airline, places }) => ({ key: airline.code, name: airline.name, count: places })).sort((a, b) => b.count - a.count) : [];
  return <PickMenu title="Airlines" any="All airlines" find="Search airlines" now={view.airline} choices={choices} onClose={onClose} onChoose={(key) => pickAirline(net, key)} unit={`Destinations from ${from?.label ?? "each"}`} />;
}
