// A place and its hotels, or the ones near the phone.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Data, type Hotel } from "../../../../../web/src/data.ts";
import { byChain, isFiltered, matches } from "../../../../../web/src/filter.ts";
import { placeItem } from "../../../../../web/src/saved.ts";
import { hotels as count, inside } from "../../../../../web/src/text.ts";
import { HotelsView } from "../../../../src/hotels.tsx";
import { NearView } from "../../../../src/nearview.tsx";
import { NEAR, NO_FILTERS, setFilters, useHotels, useStore } from "../../../../src/store.ts";
import { C } from "../../../../src/theme.ts";
import { Button, Say } from "../../../../src/ui.tsx";

const NONE: Hotel[] = [];

/** Another place starts afresh, whichever way it was reached. */
export default function PlaceScreen() {
  const { id, hotel } = useLocalSearchParams<{ id: string; hotel?: string }>();
  return id === NEAR ? <NearView key={id} open={hotel} /> : <PlaceView key={id} id={id} open={hotel} />;
}

function PlaceView({ id, open }: { id: string; open: string | undefined }) {
  const router = useRouter();
  const { data, filters } = useStore();
  const { top } = useSafeAreaInsets();
  // Kept, because an area drawn around an airport is made anew each time it is asked for.
  const place = useMemo(() => (data instanceof Data ? data.place(id) : undefined), [data, id]);
  const loaded = useHotels(data, place);
  const ready = Array.isArray(loaded);
  const all = ready ? loaded : NONE;
  const shown = useMemo(() => all.filter((h) => matches(h, filters)), [all, filters]);
  const groups = useMemo(() => byChain(shown).map(({ chain, hotels }) => ({ chain, data: hotels })), [shown]);

  if (data instanceof Data && !place) return <View style={[s.page, { paddingTop: top + 20 }]}><Say title="We couldn't find that place."><Button onPress={() => router.replace("/find")}>Search for a place</Button></Say></View>;

  const name = place?.name ?? "";
  return (
    <HotelsView name={name} open={open} all={all} shown={shown} filters={filters} whole={all} groups={groups}
      title={!ready && !place?.count ? `Hotels in ${inside(name)}` : `${count(ready ? shown.length : place!.count)} in ${inside(name)}`}
      sub={isFiltered(filters) && ready ? `${count(all.length)} with every program` : ""}
      item={place && placeItem(place)}
      say={loaded === "loading" ? <Say title="Loading hotels…" />
        : loaded === "failed" ? <Say title="We couldn't read this place's hotels." />
        : !shown.length && <Say title={`None of what you picked is in ${inside(name)}.`}><Button onPress={() => setFilters(NO_FILTERS)}>{`Show all ${count(all.length)}`}</Button></Say>} />
  );
}

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: C.panel } });
