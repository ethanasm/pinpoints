// The trains on a flight route's card. They come after the card, or not at all, and the flights never wait for them.
import { useEffect, useState } from "preact/hooks";
import { HAS_TRAINS } from "../store.ts";
import type { TrainRow, TrainsThere } from "../trains/there.ts";
import { DownIcon } from "../icons.tsx";
import type { Spot } from "./net.ts";

declare const __NEXT__: boolean;

const load = () => Promise.all([import("../trains/store.ts"), import("../trains/there.ts"), import("../trains/words.ts")]).then(([store, there, words]) => ({ ...store, ...there, ...words }));
type Side = Awaited<ReturnType<typeof load>>;
let side: Side | undefined;

export function useTrainsThere(from: Spot, to: Spot): TrainsThere | null {
  const [, ready] = useState(!!side);
  const [found, set] = useState<{ key: string; trains: TrainsThere } | null>(null);
  useEffect(() => {
    if (HAS_TRAINS && !side) load().then((all) => { side = all; ready(true); }, (error: unknown) => console.warn(error));
    else if (side?.getTrains().net === "failed") side.loadTrains();
  }, []);
  const net = side?.getTrains().net;
  const key = `${from.code} ${to.code}`;
  // The first route in a country takes a moment to work out, so the card is drawn before.
  useEffect(() => {
    if (!side || !net || typeof net === "string") return;
    const { trainsThere, weekday } = side;
    const later = setTimeout(() => set({ key, trains: trainsThere(net, from, to, weekday()) }), 30);
    return () => clearTimeout(later);
  }, [net, key]);
  return found?.key === key ? found.trains : null;
}

const Row = ({ row }: { row: TrainRow }) => (
  <button type="button" class="row" onClick={() => side!.go(row.go)}>
    <span class="two"><b>{row.name}</b><span class="sub">{row.sub}</span></span>
    <span class="right"><b>{row.right}</b><span class="sub">{row.under}</span></span>
  </button>
);

/** The trains between the same two cities. */
export function ByTrain({ trains }: { trains: TrainsThere | null }) {
  if (!trains || !(trains.rows.length || trains.notes.length)) return null;
  const all = (
    <>
      {trains.rows.map((row) => <Row key={row.key} row={row} />)}
      {trains.notes.map((n) => <p class="fine" key={n.title}>{n.title} {n.text}</p>)}
    </>
  );
  const [first] = trains.rows;
  // The new look keeps them shut, under the first of them. With only a note there is nothing to open.
  if (__NEXT__ && first) return (
    <details class="bytrain" key={trains.heading}>
      <summary><span class="two"><h3>{trains.heading}</h3><span class="sub">{[first.name, first.right].filter(Boolean).join(" · ")}</span></span><DownIcon /></summary>
      {all}
    </details>
  );
  return <section class="bytrain"><h3>{trains.heading}</h3>{all}</section>;
}
/** Whose timetables those are, for the end of the card. */
export const TrainsFoot = ({ trains }: { trains: TrainsThere | null }) => (trains?.foot ? <p class="fine">{trains.foot}</p> : null);
