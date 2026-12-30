// The Train company, From and Hotel chain menus.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { Swatch } from "../logo.tsx";
import { DropButton, PickMenu, type Choice } from "../side/menu.tsx";
import { nearOf, nearTown, weekly, type Company, type Net } from "./net.ts";
import { isWhole, servicesOf } from "./service.ts";
import { START } from "./view.ts";
import { destinationsFrom, getTrains, go, setTrains, tweak, type TrainState } from "./store.ts";

export const Drop = ({ menu, text, on }: { menu: TrainState["menu"]; text: string; on: boolean }) => <DropButton text={text} on={on} open={getTrains().menu === menu} onClick={() => setTrains({ menu, finding: false, query: "" })} />;

export function Menu({ net }: { net: Net }) {
  const { menu, view } = getTrains();
  const onClose = () => setTrains({ menu: "" });
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  const line = view.line ? servicesOf(net, view.company).find((s) => s.id === view.line) : undefined;
  if (menu === "chain") {
    const counted = (chain: ChainId) => (to ? Math.max(...to.stations.map((s) => nearOf(s, chain))) : from ? destinationsFrom(net, from, view.company).filter((d) => nearTown(d, chain)).length : line ? new Set([...line.stops].filter((s) => nearOf(s, chain)).map((s) => s.town)).size : net.whole(view.company).towns.filter(({ town }) => town.stations.some((s) => nearOf(s, chain))).length);
    const choices = CHAINS.map((c): Choice => { const count = counted(c.id); return { key: c.id, name: c.name, count, off: !count, before: <Swatch chain={c.id} /> }; });
    return <PickMenu title="Hotel chains near the station" any="Any hotel chain" find="" right now={view.chain} choices={choices} onClose={onClose} onChoose={(key) => { tweak({ chain: key as ChainId | "" }); onClose(); }}
      unit={to ? `Hotels within a mile of a station in ${to.town.name}` : "Number of places with that chain within a mile of the station"} />;
  }
  if (menu === "from") {
    const choices = net.whole(view.company).towns.filter((t) => t.places).map(({ town, places }) => ({ key: town.id, name: town.name, count: places }));
    return <PickMenu title={`Where ${net.companies.get(view.company)?.name ?? "it"} runs from`} any="From anywhere" find="Search cities" now={view.from} choices={choices} onClose={onClose} onChoose={(key) => go({ from: key, by: "" })} unit="Places by direct train from each" />;
  }
  if (menu === "line") {
    const choices = servicesOf(net, view.company).map((s) => ({ key: s.id, name: s.kind ? `${s.name}, ${s.kind}` : s.name, ...(isWhole(s) && { count: s.n }) }));
    return <PickMenu title={`${net.companies.get(view.company)?.name ?? ""} routes`} any="All routes" find="Search routes" now={view.line} choices={choices} onClose={onClose} onChoose={(key) => go({ ...START, company: view.company, line: key, chain: view.chain })} unit="Trains a week each way" />;
  }
  const rides = from && to ? net.rides(from, to) : [];
  const firms = new Map<Company, typeof rides>();
  for (const r of rides) firms.set(r.line.company, [...(firms.get(r.line.company) ?? []), r]);
  const choices = from && to ? [...firms].map(([c, own]) => ({ key: c.id, name: c.name, count: weekly(own) })) : from ? net.companiesFrom(from).map(({ company, places }) => ({ key: company.id, name: company.name, count: places })) : [];
  return <PickMenu title="Train companies" any="All companies" find="Search train companies" now={view.company} choices={choices} onClose={onClose} onChoose={(key) => go({ company: key, by: "" })} unit={from && to ? "Trains a week" : `Places from ${from?.label ?? "each"}`} />;
}
