// The menus behind two chips: every train company, and the hotel chains near the station.
import { CHAINS, type ChainId } from "../../../shared/chains.ts";
import { chainName } from "../filter.ts";
import { Swatch } from "../logo.tsx";
import { Chip, Chips } from "../shell/shell.tsx";
import { DropButton, PickMenu, type Choice } from "../side/menu.tsx";
import { nearOf, nearTown, type Net } from "./net.ts";
import { servicesOf } from "./service.ts";
import { destinationsFrom, getTrains, go, setTrains, tweak } from "./store.ts";

/** A company, and how many places its trains go to or how many there are a week. */
export interface Firm { id: string; name: string; n: number }
/** Companies shown before "more". */
const FEW = 4;

/** The companies here, each a tap to show it alone. */
function Firms({ firms }: { firms: Firm[] }) {
  const { view, menu } = getTrains();
  const few = firms.slice(0, firms.length === FEW + 1 ? FEW + 1 : FEW);
  const picked = firms.find((f) => f.id === view.company);
  if (picked && !few.includes(picked)) few[few.length - 1] = picked;
  return (
    <>
      {few.map((f) => <Chip key={f.id} name={f.name} count={f.n} on={f === picked} onClick={() => go({ company: f === picked ? "" : f.id, by: "" })} />)}
      {firms.length > few.length && <DropButton text={`${firms.length - few.length} more`} on={false} open={menu === "company"} onClick={() => setTrains({ menu: "company" })} />}
    </>
  );
}

/** One company that runs everything isn't a choice, unless it was picked. */
export function Filters({ firms = [], hotels = false }: { firms?: Firm[]; hotels?: boolean }) {
  const { view: { chain, company }, menu } = getTrains();
  const some = firms.length > 1 || (!!company && !!firms.length);
  if (!some && !hotels) return null;
  return (
    <Chips label="Filters">
      {some && <Firms firms={firms} />}
      {hotels && <DropButton text={chain ? chainName(chain) : "Hotels near the station"} on={!!chain} open={menu === "chain"} onClick={() => setTrains({ menu: "chain" })} />}
    </Chips>
  );
}

export function Menu({ net, firms }: { net: Net; firms: Firm[] }) {
  const { menu, view } = getTrains();
  const onClose = () => setTrains({ menu: "" });
  if (menu === "company") {
    return <PickMenu title="Train companies" any="All companies" find="Search train companies" now={view.company} choices={firms.map((f) => ({ key: f.id, name: f.name, count: f.n }))} onClose={onClose} onChoose={(company) => go({ company, by: "" })} unit={view.to ? "Trains a week" : "Places by direct train from here"} />;
  }
  const from = net.spot(view.from);
  const line = view.line ? servicesOf(net, view.company).find((s) => s.id === view.line) : undefined;
  const counted = (chain: ChainId) => (from ? destinationsFrom(net, from, view.company).filter((d) => nearTown(d, chain)).length : line ? new Set([...line.stops].filter((s) => nearOf(s, chain)).map((s) => s.town)).size : net.whole(view.company).towns.filter(({ town }) => town.stations.some((s) => nearOf(s, chain))).length);
  const choices = CHAINS.map((c): Choice => { const count = counted(c.id); return { key: c.id, name: c.name, count, off: !count, before: <Swatch chain={c.id} /> }; });
  return <PickMenu title="Hotel chains near the station" any="Any hotel chain" find="" now={view.chain} choices={choices} onClose={onClose} onChoose={(key) => { tweak({ chain: key as ChainId | "" }); onClose(); }} unit="Number of places with that chain within a mile of the station" />;
}
