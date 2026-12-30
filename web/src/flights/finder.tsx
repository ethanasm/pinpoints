// The one search box: an airline, an airport or a route.
import { PinIcon, PlaneIcon, RouteIcon, SwapIcon } from "../icons.tsx";
import { Chip, FinderBox, FinderScreen, type Box } from "../side/box.tsx";
import { Net } from "./net.ts";
import type { Hit } from "./search.ts";
import { getFlights, go, loadFlights, offers, setFlights, shutFind } from "./store.ts";
import { START } from "./view.ts";

export const HINT = "Airline, airport or route";
export const KindIcon = ({ kind }: { kind: Hit["kind"] }) => (kind === "airline" ? <PlaneIcon /> : kind === "airport" ? <PinIcon /> : <RouteIcon />);

function Chips() {
  const { net, view } = getFlights();
  if (!(net instanceof Net)) return null;
  const [from, to, airline] = [net.spot(view.from), net.spot(view.to), net.airlines.get(view.airline)];
  const code = (spot: typeof from) => (spot!.airports.length > 1 ? "all" : spot!.code);
  return (
    <>
      {from && <Chip name={from.label} code={code(from)} short={from.code} onDrop={() => go(to ? { from: view.to, to: "" } : view.airline ? { from: "" } : START)} />}
      {from && to && <button type="button" class="swap" aria-label="Swap direction" onClick={() => go({ from: view.to, to: view.from })}><SwapIcon /></button>}
      {to && <Chip name={to.label} code={code(to)} short={to.code} onDrop={() => go({ to: "" })} />}
      {!from && airline && <Chip name={airline.name} onDrop={() => go(START)} />}
    </>
  );
}

function box(): Box<Hit> {
  const { net, view, finding, query, row } = getFlights();
  return {
    id: "fly", label: "Search for an airline, airport or route", screen: "Search flights", list: "Airlines, airports and routes", what: "flights",
    hint: view.to ? "" : view.from ? "Add a destination" : HINT,
    picked: !!view.from || !!view.airline,
    before: view.from && net instanceof Net ? `Busiest routes from ${net.spot(view.from)?.label ?? "here"}` : "For example",
    advice: "Try a city, an airport code such as SFO, or a route such as SFO to Tokyo.",
    net: net instanceof Net ? "ready" : net, finding, query, row, offers,
    icon: (kind) => <KindIcon kind={kind as Hit["kind"]} />, chips: <Chips />,
    set: setFlights, shut: shutFind, pick: (hit) => go(hit.go), retry: loadFlights,
    undo: () => go(view.to ? { to: "" } : view.airline ? { airline: "" } : START),
  };
}

export const Finder = () => <FinderBox box={box()} />;
export const FindScreen = () => <FinderScreen box={box()} />;
