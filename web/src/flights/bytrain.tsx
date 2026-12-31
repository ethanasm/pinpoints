// The trains on a flight route's card. They come after the card, or not at all, and the flights never wait for them.
import { useEffect, useState } from "preact/hooks";
import { HAS_TRAINS } from "../store.ts";
import type { TrainRow, TrainsThere } from "../trains/there.ts";
import type { Spot } from "./net.ts";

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
    <span class="two"><b>{row.name}</b>{row.sub && <span class="sub">{row.sub}</span>}</span>
    {(row.right || row.under) && <span class="right"><b>{row.right}</b>{row.under && <span class="sub">{row.under}</span>}</span>}
  </button>
);

/** The way there by train, for beside the flights. */
export const ByTrain = ({ trains }: { trains: TrainsThere | null }) => (trains?.way ? <section><h3>By train</h3><Row row={trains.way} /></section> : null);

/** The routes from where the flight lands. */
export function TrainsFrom({ trains }: { trains: TrainsThere | null }) {
  if (!trains) return null;
  const { from, notes, foot } = trains;
  return (
    <section class="onward">
      {from ? <><h3>{from.heading}</h3>{from.rows.map((row) => <Row key={row.key} row={row} />)}<button type="button" class="quiet" onClick={() => side!.go(from.go)}>{from.all}</button></> : !!notes.length && <h3>Trains</h3>}
      {notes.map((n) => <p class="fine" key={n.title}>{n.title} {n.text}</p>)}
      {foot && <p class="fine">{foot}</p>}
    </section>
  );
}
