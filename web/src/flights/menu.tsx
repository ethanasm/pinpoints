// The Airline, From and Hotel chain menus.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { chainName } from "../filter.ts";
import { Swatch } from "../logo.tsx";
import { DropButton, PickMenu, type Choice } from "../side/menu.tsx";
import { nearOf, type Net } from "./net.ts";
import { destinationsFrom, getFlights, go, setFlights, tweak, type FlightState } from "./store.ts";

export const Drop = ({ menu, text, on }: { menu: FlightState["menu"]; text: string; on: boolean }) => <DropButton text={text} on={on} open={getFlights().menu === menu} onClick={() => setFlights({ menu, finding: false, query: "" })} />;

export function Menu({ net }: { net: Net }) {
  const { menu, view } = getFlights();
  const onClose = () => setFlights({ menu: "" });
  const from = net.spot(view.from);
  const to = net.spot(view.to);
  if (menu === "chain") {
    const places = to ? to.airports : from ? destinationsFrom(net, from, view.airline).map((d) => d.to) : net.whole(view.airline).airports.map((a) => a.airport);
    const choices = CHAINS.map((c): Choice => {
      const count = to ? Math.max(...places.map((a) => nearOf(a, c.id))) : places.filter((a) => nearOf(a, c.id)).length;
      return { key: c.id, name: c.name, count, off: !count, before: <Swatch chain={c.id} /> };
    });
    return <PickMenu title="Hotel chains near the airport" any="Any hotel chain" find="" right now={view.chain} choices={choices} onClose={onClose} onChoose={(key) => { tweak({ chain: key as ChainId | "" }); onClose(); }}
      unit={to ? `Hotels within 40 miles of ${to.label}` : "Number of places with that chain within 40 miles of the airport"} />;
  }
  if (menu === "from") {
    const choices = net.whole(view.airline).airports.filter((a) => a.places).map(({ airport, places }) => ({ key: airport.code, name: `${airport.label} ${airport.code}`, count: places }));
    return <PickMenu title={`Where ${net.airlines.get(view.airline)?.name ?? "it"} flies from`} any="From anywhere" find="Search airports" now={view.from} choices={choices} onClose={onClose} onChoose={(key) => go({ from: key })} unit="Destinations from each" />;
  }
  const choices = from && to
    ? [...new Set(net.between(from, to).flatMap((p) => p.legs.map((l) => l.airline)))].map((a) => ({ key: a.code, name: a.name, count: net.between(from, to, a.code).reduce((n, p) => n + p.n, 0) }))
    : from ? net.airlinesFrom(from).map(({ airline, places }) => ({ key: airline.code, name: airline.name, count: places })) : [];
  return <PickMenu title="Airlines" any="All airlines" find="Search airlines" now={view.airline} choices={choices} onClose={onClose} onChoose={(key) => go({ airline: key, by: "place" })} unit={from && to ? "Flights a week" : `Destinations from ${from?.label ?? "each"}`} />;
}

export const chainText = (chain: ChainId | "") => (chain ? chainName(chain) : "Any hotel chain");
