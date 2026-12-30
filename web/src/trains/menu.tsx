// The Train company, From and Hotel chain menus.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { Swatch } from "../logo.tsx";
import { DropButton, PickMenu, type Choice } from "../side/menu.tsx";
import { nearOf, nearTown, weekly, type Company, type Net } from "./net.ts";
import { destinationsFrom, getTrains, go, setTrains, tweak, type TrainState } from "./store.ts";

export const Drop = ({ menu, text, on }: { menu: TrainState["menu"]; text: string; on: boolean }) => <DropButton text={text} on={on} open={getTrains().menu === menu} onClick={() => setTrains({ menu, finding: false, query: "" })} />;

export function Menu({ net }: { net: Net }) {
  const { menu, view } = getTrains();
  const onClose = () => setTrains({ menu: "" });
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  if (menu === "chain") {
    const counted = (chain: ChainId) => (to ? Math.max(...to.stations.map((s) => nearOf(s, chain))) : from ? destinationsFrom(net, from, view.company).filter((d) => nearTown(d, chain)).length : net.whole(view.company).towns.filter(({ town }) => town.stations.some((s) => nearOf(s, chain))).length);
    const choices = CHAINS.map((c): Choice => { const count = counted(c.id); return { key: c.id, name: c.name, count, off: !count, before: <Swatch chain={c.id} /> }; });
    return <PickMenu title="Hotel chains near the station" any="Any hotel chain" find="" right now={view.chain} choices={choices} onClose={onClose} onChoose={(key) => { tweak({ chain: key as ChainId | "" }); onClose(); }}
      unit={to ? `Hotels within a mile of a station in ${to.town.name}` : "Number of places with that chain within a mile of the station"} />;
  }
  if (menu === "from") {
    const choices = net.whole(view.company).towns.filter((t) => t.places).map(({ town, places }) => ({ key: town.id, name: town.name, count: places }));
    return <PickMenu title={`Where ${net.companies.get(view.company)?.name ?? "it"} runs from`} any="From anywhere" find="Search cities" now={view.from} choices={choices} onClose={onClose} onChoose={(key) => go({ from: key })} unit="Places by direct train from each" />;
  }
  const rides = from && to ? net.rides(from, to) : [];
  const firms = new Map<Company, typeof rides>();
  for (const r of rides) firms.set(r.line.company, [...(firms.get(r.line.company) ?? []), r]);
  const choices = from && to ? [...firms].map(([c, own]) => ({ key: c.id, name: c.name, count: weekly(own) })) : from ? net.companiesFrom(from).map(({ company, places }) => ({ key: company.id, name: company.name, count: places })) : [];
  return <PickMenu title="Train companies" any="All companies" find="Search train companies" now={view.company} choices={choices} onClose={onClose} onChoose={(key) => go({ company: key, by: "place" })} unit={from && to ? "Trains a week" : `Places from ${from?.label ?? "each"}`} />;
}
