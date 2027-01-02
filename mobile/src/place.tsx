// The hotels of one place.
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Data, type Hotel } from "../../web/src/data.ts";
import { byChain, isFiltered, matches, type Filters } from "../../web/src/filter.ts";
import { placeItem } from "../../web/src/saved.ts";
import { airportName, hotels as count, inside, nearest } from "../../web/src/text.ts";
import { HotelsView } from "./hotels.tsx";
import { NO_FILTERS, setFilters, useHotels, useStore } from "./store.ts";
import { C, NEXT } from "./theme.ts";
import { Button, Say } from "./ui.tsx";

const NONE: Hotel[] = [];

/** `own` is for one that lies over the screen it was opened from. It has programs and brands of its own, and its name is only a title, as another place would be a place of the Hotels tab. */
export function PlaceView({ id, open, own }: { id: string; open: string | undefined; own?: { filters: Filters; set: (to: Filters) => void } }) {
  const router = useRouter();
  const { data, filters: shared } = useStore();
  const { filters, set } = own ?? { filters: shared, set: setFilters };
  const { top } = useSafeAreaInsets();
  // Kept, because an area drawn around an airport is made anew each time it is asked for.
  const place = useMemo(() => (data instanceof Data ? data.place(id) : undefined), [data, id]);
  const loaded = useHotels(data, place);
  const ready = Array.isArray(loaded);
  const all = ready ? loaded : NONE;
  const shown = useMemo(() => all.filter((h) => matches(h, filters)), [all, filters]);
  // In the new look the hotels near an airport say how far they are from it, however many programs there are.
  const airport = NEXT && place?.ring?.code ? place.ring : undefined;
  const groups = useMemo(() => (airport ? [{ data: nearest(shown, airport) }] : byChain(shown).map(({ chain, hotels }) => ({ chain, data: hotels }))), [shown, airport]);
  const whole = useMemo(() => (airport && all.length ? [...all, airport] : all), [all, airport]);

  if (data instanceof Data && !place) return <View style={[s.page, { paddingTop: top + 20 }]}><Say title="We couldn't find that place.">{own ? <Button onPress={() => router.back()}>Back</Button> : <Button onPress={() => router.replace("/find")}>Search for a place</Button>}</Say></View>;

  const name = place?.name ?? "";
  return (
    <HotelsView name={name} open={open} all={all} shown={shown} filters={filters} onFilters={set} whole={whole} groups={groups} airport={airport} over={!!own}
      title={airport ? (ready ? `${count(shown.length)} near ${airport.code}` : `Hotels near ${airport.code}`) : !ready && !place?.count ? `Hotels in ${inside(name)}` : `${count(ready ? shown.length : place!.count)} in ${inside(name)}`}
      sub={airport ? `Within ${Math.round(airport.reach / 1.609344)} miles of ${airportName(airport.code!)}` : isFiltered(filters) && ready ? `${count(all.length)} with every program` : ""}
      item={place && placeItem(place)}
      say={loaded === "loading" ? <Say title="Loading hotels…" />
        : loaded === "failed" ? <Say title="We couldn't read this place's hotels." />
        : !shown.length && <Say title={`None of what you picked is ${airport ? `near ${airport.code}` : `in ${inside(name)}`}.`}><Button onPress={() => set(NO_FILTERS)}>{`Show all ${count(all.length)}`}</Button></Say>} />
  );
}

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: C.panel } });
