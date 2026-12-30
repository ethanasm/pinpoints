// The search of the Trains tab: a train, a company, a city or a route.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { search } from "../../../../web/src/search.ts";
import { offersFor, type Hit } from "../../../../web/src/trains/search.ts";
import { servicesOf } from "../../../../web/src/trains/service.ts";
import { START, writeTrains } from "../../../../web/src/trains/view.ts";
import { Chip, Chips, Finder, FoundRow } from "../../../src/finder.tsx";
import { useStore } from "../../../src/store.ts";
import { showing, trainSource, viewOf } from "../../../src/trains/store.ts";
import { HINT } from "../../../src/trains/words.ts";
import { Round } from "../../../src/ui.tsx";

export default function Find() {
  const router = useRouter();
  const { at } = useLocalSearchParams<{ at?: string }>();
  const now = trainSource.use();
  const { index: hotels } = useStore();
  useEffect(() => void trainSource.load(), []);
  const [view, setView] = useState(() => viewOf(at));
  // The hotels know cities that have no trains here, so that a search for one gets an answer.
  const find = useCallback((query: string) => (typeof now === "string" ? [] : offersFor(now.net, now.index, query, view, (q) => search(hotels, q, 30).filter((p) => p.kind === "city" || p.kind === "country"))), [now, hotels, view]);
  const net = typeof now === "string" ? undefined : now.net;
  const [from, to, company] = [net?.spot(view.from), net?.spot(view.to), net?.companies.get(view.company)];
  const line = net && company && !from && view.line ? servicesOf(net, company.id).find((s) => s.id === view.line) : undefined;
  // It takes this screen's place, so that going back never lands on an old search.
  const pick = (hit: Hit) => router.replace(showing(hit.go));
  return (
    <Finder hint={from && !to ? "Add a destination" : HINT} label="Search for a train, company, city or route" find={find} keyOf={(hit) => writeTrains(hit.go)} onPick={pick}
      busy={now === "loading"} before={from ? `Popular from ${from.label}` : "For example"} advice="Try a train such as the Coast Starlight, a company, a city, or a route such as Paris to Lyon."
      picked={!!(from || company) && (
        <Chips>
          {from && <Chip name={from.label} onDrop={() => setView(to ? { ...view, from: view.to, to: "" } : view.company ? { ...view, from: "" } : START)} />}
          {from && to && <Round icon="arrow.left.arrow.right" label="Swap direction" onPress={() => router.replace(showing({ ...view, from: view.to, to: view.from }))} />}
          {to && <Chip name={to.label} onDrop={() => setView({ ...view, to: "" })} />}
          {!from && company && <Chip name={line?.name ?? company.name} onDrop={() => setView(line ? { ...START, company: company.id } : START)} />}
        </Chips>
      )}
      row={(item) => <FoundRow name={item.title} label={item.title} sub={item.sub} right={item.right} onPress={() => pick(item)} />} />
  );
}
