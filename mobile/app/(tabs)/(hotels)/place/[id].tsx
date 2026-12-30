// A place: its hotels on the map, and the list over it. The open hotel is part of the address.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, SectionList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Data, type Hotel } from "../../../../../web/src/data.ts";
import { byChain, chainName, isFiltered, matches } from "../../../../../web/src/filter.ts";
import { brandAndChain, hotels as count, inside, missingBrand } from "../../../../../web/src/text.ts";
import { FilterMenu, type Menu } from "../../../../src/filters.tsx";
import { HotelCard } from "../../../../src/hotel.tsx";
import { HotelMap } from "../../../../src/map.tsx";
import { MAP_CREDIT, SheetHead, Stage, useListEnd } from "../../../../src/stage.tsx";
import { NO_FILTERS, setFilters, useHotels, useStore } from "../../../../src/store.ts";
import { C, T } from "../../../../src/theme.ts";
import { Button, Pill, Round, Say, Swatch } from "../../../../src/ui.tsx";

const NONE: Hotel[] = [];

/** What a filter button says: its name, the one thing ticked, or how many. */
const label = (name: string, ticked: string[]) => (ticked.length > 1 ? `${name}: ${ticked.length}` : (ticked[0] ?? name));

/** Another place starts afresh, whichever way it was reached. */
export default function PlaceScreen() {
  const { id, hotel } = useLocalSearchParams<{ id: string; hotel?: string }>();
  return <PlaceView key={id} id={id} open={hotel} />;
}

function PlaceView({ id, open }: { id: string; open: string | undefined }) {
  const router = useRouter();
  const { data, filters } = useStore();
  const { top } = useSafeAreaInsets();
  const end = useListEnd();
  // Kept, because an area drawn around an airport is made anew each time it is asked for.
  const place = useMemo(() => (data instanceof Data ? data.place(id) : undefined), [data, id]);
  const loaded = useHotels(data, place);
  const all = Array.isArray(loaded) ? loaded : NONE;
  const shown = useMemo(() => all.filter((h) => matches(h, filters)), [all, filters]);
  const sections = useMemo(() => byChain(shown).map(({ chain, hotels }) => ({ chain, data: hotels })), [shown]);
  const hotel = open ? all.find((h) => h.id === open) : undefined;
  const [group, setGroup] = useState<Hotel[]>();
  const [menu, setMenu] = useState<Menu>("");
  const [stop, setStop] = useState(1);
  const list = useRef<SectionList<Hotel>>(null);
  useEffect(() => {
    setGroup(undefined);
    // A hotel that the filters now hide closes, as its pin is gone.
    if (hotel && !shown.includes(hotel)) router.setParams({ hotel: undefined });
  }, [shown]);

  const pick = useCallback((h: Hotel | undefined) => {
    router.setParams({ hotel: h?.id });
    // The map is the point of opening a hotel from a long list.
    if (h) setStop((at) => Math.max(1, at));
  }, [router]);
  const showGroup = useCallback((hotels: Hotel[]) => {
    pick(undefined);
    setGroup(hotels);
    setStop(1);
  }, [pick]);

  if (data instanceof Data && !place) return <View style={[s.page, { paddingTop: top + 20 }]}><Say title="We couldn't find that place."><Button onPress={() => router.replace("/find")}>Search for a place</Button></Say></View>;

  const name = place?.name ?? "";
  const filtered = isFiltered(filters);
  const title = hotel ? hotel.name : group ? `${count(group.length)} around here` : !Array.isArray(loaded) && !place?.count ? `Hotels in ${inside(name)}` : `${count(Array.isArray(loaded) ? shown.length : place!.count)} in ${inside(name)}`;
  const row = (h: Hotel, whole: boolean) => (
    <Pressable key={h.id} testID="row" accessibilityRole="button" onPress={() => pick(h)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.ground }]}>
      <Text style={T.bold}>{h.name}</Text>
      {whole ? <View style={s.who}><Swatch chain={h.chain} /><Text style={T.sub}>{brandAndChain(h)}</Text></View> : !!missingBrand(h) && <Text style={T.sub}>{missingBrand(h)}</Text>}
    </Pressable>
  );
  return (
    <>
      <Stage name={name} hint="Change the place" onFind={() => router.push("/find")} at={stop} onStop={setStop} credit={all.length ? MAP_CREDIT : ""}
        // It waits for the hotels, so that it opens in the right spot.
        map={(top, bottom) => !!all.length && <HotelMap hotels={shown} whole={all} picked={hotel} top={top} bottom={bottom} onHotel={pick} onGroup={showGroup} />}
        pills={!!all.length && (
          <>
            <Pill on={!!filters.chains.size} onPress={() => setMenu("chain")}>{label("Program", [...filters.chains].map(chainName))}</Pill>
            <Pill on={!!filters.brands.size} onPress={() => setMenu("brand")}>{label("Brand", [...filters.brands].map((key) => key.slice(key.indexOf("/") + 1)))}</Pill>
          </>
        )}
        head={(
          <SheetHead title={title} sub={!hotel && !group && filtered && Array.isArray(loaded) ? `${count(all.length)} with every program` : ""}>
            {(hotel || group) && <Round icon="xmark" label="Close" onPress={() => (hotel ? pick(undefined) : setGroup(undefined))} />}
          </SheetHead>
        )}>
        {hotel ? <HotelCard hotel={hotel} />
          : group ? <SectionList sections={[{ data: group }]} keyExtractor={(h) => h.id} renderItem={({ item }) => row(item, true)} contentContainerStyle={end} />
          : loaded === "loading" ? <Say title="Loading hotels…" />
          : loaded === "failed" ? <Say title="We couldn't read this place's hotels." />
          : !shown.length ? <Say title={`None of what you picked is in ${inside(name)}.`}><Button onPress={() => setFilters(NO_FILTERS)}>{`Show all ${count(all.length)}`}</Button></Say>
          : (
            <SectionList ref={list} sections={sections} keyExtractor={(h) => h.id} renderItem={({ item }) => row(item, false)} contentContainerStyle={end} initialNumToRender={14}
              renderSectionHeader={({ section }) => <View style={s.chain}><Swatch chain={section.chain} /><Text accessibilityRole="header" style={[T.head, s.chainName]}>{chainName(section.chain)}</Text><Text style={T.sub}>{section.data.length.toLocaleString("en-US")}</Text></View>} />
          )}
      </Stage>
      <FilterMenu menu={menu} all={all} filters={filters} shown={shown.length} onClose={() => setMenu("")} />
    </>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.white },
  row: { minHeight: 48, justifyContent: "center", gap: 2, paddingHorizontal: 20, paddingVertical: 9 },
  who: { flexDirection: "row", alignItems: "center", gap: 7 },
  chain: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: C.white },
  chainName: { flex: 1, fontSize: 17, color: C.teal },
});
