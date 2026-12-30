// The search of the Flights tab: an airline, an airport or a route.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { offersFor, type Hit } from "../../../../web/src/flights/search.ts";
import { START, writeFlights } from "../../../../web/src/flights/view.ts";
import { Chip, Chips, Finder, FoundRow } from "../../../src/finder.tsx";
import { flightSource, showing, viewOf } from "../../../src/flights/store.ts";
import { HINT } from "../../../src/flights/words.ts";
import { Round } from "../../../src/ui.tsx";

export default function Find() {
  const router = useRouter();
  const { at } = useLocalSearchParams<{ at?: string }>();
  const now = flightSource.use();
  useEffect(() => void flightSource.load(), []);
  const [view, setView] = useState(() => viewOf(at));
  const [query, setQuery] = useState("");
  // Finding takes a moment, and typing shouldn't wait for it.
  const asked = useDeferredValue(query);
  const found = useMemo(() => (typeof now === "string" ? [] : offersFor(now.net, now.index, asked, view)), [now, asked, view]);
  const net = typeof now === "string" ? undefined : now.net;
  const [from, to, airline] = [net?.spot(view.from), net?.spot(view.to), net?.airlines.get(view.airline)];
  // It takes this screen's place, so that going back never lands on an old search.
  const pick = (hit: Hit) => router.replace(showing(hit.go));
  return (
    <Finder hint={from && !to ? "Add a destination" : HINT} label="Search for an airline, airport or route" query={query} onQuery={setQuery} found={found} keyOf={(hit) => writeFlights(hit.go)} onPick={pick}
      busy={now === "loading"} before={from ? `Busiest routes from ${from.label}` : "For example"} advice="Try a city, an airport code such as SFO, or a route such as SFO to Tokyo."
      picked={!!(from || airline) && (
        <Chips>
          {from && <Chip name={from.label} onDrop={() => setView(to ? { ...view, from: view.to, to: "" } : view.airline ? { ...view, from: "" } : START)} />}
          {from && to && <Round icon="arrow.left.arrow.right" label="Swap direction" onPress={() => router.replace(showing({ ...view, from: view.to, to: view.from }))} />}
          {to && <Chip name={to.label} onDrop={() => setView({ ...view, to: "" })} />}
          {!from && airline && <Chip name={airline.name} onDrop={() => setView(START)} />}
        </Chips>
      )}
      row={({ item }) => <FoundRow name={item.title} label={item.title} sub={item.sub} right={item.right} onPress={() => pick(item)} />} />
  );
}
