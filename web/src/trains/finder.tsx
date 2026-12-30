// The one search box: a train company, a city or station, or a route.
import { CityIcon, PinIcon, RouteIcon, SwapIcon, TrainIcon, WarnIcon } from "../icons.tsx";
import { Chip, FinderBox, FinderScreen, type Box } from "../side/box.tsx";
import { Net } from "./net.ts";
import type { Hit } from "./search.ts";
import { getTrains, go, loadTrains, lostPlace, offers, setTrains, shutFind } from "./store.ts";
import { START } from "./view.ts";

export const HINT = "Train company, city or route";
export const KindIcon = ({ kind }: { kind: Hit["kind"] }) => (kind === "company" ? <TrainIcon /> : kind === "city" ? <CityIcon /> : kind === "station" ? <PinIcon /> : kind === "missing" ? <WarnIcon /> : <RouteIcon />);

function Chips() {
  const { net, view } = getTrains();
  if (!(net instanceof Net)) return null;
  const [from, to, company] = [net.spot(view.from), net.spot(view.to), net.companies.get(view.company)];
  const lost = view.from && !from ? lostPlace(net, view.from) : undefined;
  return (
    <>
      {lost && <Chip name={lost.name} onDrop={() => go(START)} />}
      {from && <Chip name={from.label} onDrop={() => go(to ? { from: view.to, to: "" } : view.company ? { from: "" } : START)} />}
      {from && to && <button type="button" class="swap" aria-label="Swap direction" onClick={() => go({ from: view.to, to: view.from })}><SwapIcon /></button>}
      {to && <Chip name={to.label} onDrop={() => go({ to: "" })} />}
      {!from && company && <Chip name={company.name} onDrop={() => go(START)} />}
    </>
  );
}

function box(): Box<Hit> {
  const { net, view, finding, query, row } = getTrains();
  const from = net instanceof Net ? net.spot(view.from) : undefined;
  return {
    id: "rail", label: "Search for a train company, city or route", screen: "Search trains", list: "Train companies, cities, stations and routes", what: "trains",
    hint: view.to ? "" : from ? "Add a destination" : HINT,
    picked: !!view.from || !!view.company,
    before: from ? `Popular from ${from.label}` : "For example",
    advice: "Try a city, a train company such as Amtrak, or a route such as Paris to Lyon.",
    net: net instanceof Net ? "ready" : net, finding, query, row, offers,
    icon: (kind) => <KindIcon kind={kind as Hit["kind"]} />, chips: <Chips />,
    set: setTrains, shut: shutFind, pick: (hit) => go(hit.go), retry: loadTrains,
    undo: () => go(view.to ? { to: "" } : from && view.company ? { company: "" } : START),
  };
}

export const Finder = () => <FinderBox box={box()} />;
export const FindScreen = () => <FinderScreen box={box()} />;
