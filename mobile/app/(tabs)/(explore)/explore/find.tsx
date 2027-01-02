// The search of the Explore tab: where someone leaves from, and a second place for whoever they meet.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { spotsOf } from "../../../../../web/src/explore/page.ts";
import { addFrom, dropFrom, offers, type Offer } from "../../../../src/explore/from.ts";
import { HINT, showing, viewOf } from "../../../../src/explore/store.ts";
import { Chip, Chips, Finder, FoundRow } from "../../../../src/finder.tsx";
import { flightSource } from "../../../../src/flights/store.ts";

export default function Find() {
  const router = useRouter();
  const { at } = useLocalSearchParams<{ at?: string }>();
  const now = flightSource.use();
  useEffect(() => void flightSource.load(), []);
  const [view, setView] = useState(() => viewOf(at));
  const find = useCallback((query: string) => (typeof now === "string" ? [] : offers(now.net, now.index, query, view)), [now, view]);
  const from = typeof now === "string" ? [] : spotsOf(now.net, view);
  // It takes this screen's place, so that going back never lands on an old search.
  const pick = (offer: Offer) => { if (!offer.there) router.replace(showing(addFrom(view, offer.go.from))); };
  const drop = (code: string) => { const less = dropFrom(view, code); if (less.from.length) router.replace(showing(less)); else setView(less); };
  return (
    <Finder hint={!from.length ? HINT : from.length > 1 ? "Another 2nd city" : "Add a 2nd city"} label="Search for a city or airport to leave from" find={find} keyOf={(offer) => offer.go.from} onPick={pick}
      busy={now === "loading"} before="For example" advice="Try a city, or an airport code such as SFO."
      picked={from.length > 0 && <Chips>{from.map((spot) => <Chip key={spot.code} name={spot.label} onDrop={() => drop(spot.code)} />)}</Chips>}
      row={(offer) => <FoundRow name={offer.title} label={offer.title} sub={offer.sub} right={offer.right} off={offer.there} onPress={() => pick(offer)} />} />
  );
}
