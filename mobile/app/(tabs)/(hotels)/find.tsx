// The search for a place.
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Text } from "react-native";
import type { Place } from "../../../../web/src/data.ts";
import { mark, search } from "../../../../web/src/search.ts";
import { hotels, placeLine } from "../../../../web/src/text.ts";
import { Finder, FoundRow } from "../../../src/finder.tsx";
import { useStore } from "../../../src/store.ts";
import { FONT } from "../../../src/theme.ts";

function Marked({ text, query }: { text: string; query: string }) {
  const [before, hit, after] = mark(text, query);
  return <>{before}<Text style={{ fontFamily: FONT.bold }}>{hit}</Text>{after}</>;
}

export default function Find() {
  const router = useRouter();
  const { index } = useStore();
  const [query, setQuery] = useState("");
  const asked = query.trim();
  const found = useMemo(() => search(index, asked, 20), [index, asked]);
  // Back to the place that was open, now showing this one, so that its map isn't left running behind another.
  // From the start screen, it takes this screen's place. Going back never lands on an old search.
  const pick = (place: Place) => router.dismissTo({ pathname: "/place/[id]", params: { id: place.id } });
  return (
    <Finder hint="Region, island or city" label="Search for a place" query={query} onQuery={setQuery} found={found} keyOf={(place) => place.id} onPick={pick} advice="Check the spelling, or try a larger area."
      row={({ item }) => <FoundRow name={<Marked text={item.name} query={asked} />} label={item.name} sub={placeLine(item, found)} right={hotels(item.count)} onPress={() => pick(item)} />} />
  );
}
