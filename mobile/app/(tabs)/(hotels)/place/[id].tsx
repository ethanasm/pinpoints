// A place: its hotels on the map, and the list over it. The open hotel is part of the address.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, SectionList, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Data, type Hotel } from "../../../../../web/src/data.ts";
import { byChain, chainName, isFiltered, matches } from "../../../../../web/src/filter.ts";
import { brandAndChain, hotels as count, inside, missingBrand } from "../../../../../web/src/text.ts";
import { FilterMenu, type Menu } from "../../../../src/filters.tsx";
import { HotelCard } from "../../../../src/hotel.tsx";
import { HotelMap } from "../../../../src/map.tsx";
import { Sheet } from "../../../../src/sheet.tsx";
import { NO_FILTERS, setFilters, useHotels, useStore } from "../../../../src/store.ts";
import { C, FONT, T } from "../../../../src/theme.ts";
import { Button, FieldButton, Pill, Round, Say, Swatch } from "../../../../src/ui.tsx";

const NONE: Hotel[] = [];
/** The tab bar floats over the bottom of the screen. */
const TABS = 60;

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
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const place = data instanceof Data ? data.place(id) : undefined;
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

  const head = insets.top + 8 + 52;
  const stops: [number, number, number] = [head + 12, Math.round(height * 0.47), height - insets.bottom - TABS - 104];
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

  if (data instanceof Data && !place) return <View style={[s.page, { paddingTop: insets.top + 20 }]}><Say title="We couldn't find that place."><Button onPress={() => router.replace("/find")}>Search for a place</Button></Say></View>;

  const name = place?.name ?? "";
  const filtered = isFiltered(filters);
  const title = hotel ? hotel.name : group ? `${count(group.length)} around here` : `${count(Array.isArray(loaded) ? shown.length : (place?.count ?? 0))} in ${inside(name)}`;
  const row = (h: Hotel, whole: boolean) => (
    <Pressable key={h.id} testID="row" accessibilityRole="button" onPress={() => pick(h)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.ground }]}>
      <Text style={T.bold}>{h.name}</Text>
      {whole ? <View style={s.who}><Swatch chain={h.chain} /><Text style={T.sub}>{brandAndChain(h)}</Text></View> : !!missingBrand(h) && <Text style={T.sub}>{missingBrand(h)}</Text>}
    </Pressable>
  );
  const end = { paddingBottom: insets.bottom + TABS + 24 };
  return (
    <View style={s.page}>
      {/* It waits for the hotels, so that it opens in the right spot. */}
      {!!all.length && <HotelMap hotels={shown} whole={all} picked={hotel} top={head + 60} bottom={height - stops[Math.max(1, stop)]!} onHotel={pick} onGroup={showGroup} />}
      <View style={[s.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        <View style={s.bar}>
          <Round icon="chevron.left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
          <FieldButton text={name} hint="Change the place" onPress={() => router.push("/find")} style={[s.field, T.shadow]} />
        </View>
        {stop > 0 && !!all.length && (
          <View style={s.pills}>
            <Pill on={!!filters.chains.size} onPress={() => setMenu("chain")}>{label("Program", [...filters.chains].map(chainName))}</Pill>
            <Pill on={!!filters.brands.size} onPress={() => setMenu("brand")}>{label("Brand", [...filters.brands].map((key) => key.slice(key.indexOf("/") + 1)))}</Pill>
          </View>
        )}
      </View>
      {stop > 0 && !!all.length && <Pressable accessibilityRole="link" hitSlop={10} onPress={() => void Linking.openURL("https://www.openstreetmap.org/copyright")} style={[s.credit, { top: stops[stop]! - 26 }]}><Text style={s.creditText}>OpenFreeMap © OpenMapTiles © OpenStreetMap</Text></Pressable>}
      <Sheet stops={stops} at={stop} onStop={setStop} height={height}
        head={(
          <View style={s.title}>
            <View style={s.words}>
              <Text accessibilityRole="header" testID="title" style={[T.head, s.big]} numberOfLines={3}>{title}</Text>
              {!hotel && !group && filtered && Array.isArray(loaded) && <Text style={T.sub}>{count(all.length)} with every program</Text>}
            </View>
            {(hotel || group) && <Round icon="xmark" label="Close" onPress={() => (hotel ? pick(undefined) : setGroup(undefined))} />}
          </View>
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
      </Sheet>
      <FilterMenu menu={menu} all={all} filters={filters} shown={shown.length} onClose={() => setMenu("")} />
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F3F1ED" },
  top: { position: "absolute", left: 16, right: 16, gap: 10 },
  bar: { flexDirection: "row", alignItems: "center", gap: 10 },
  field: { flex: 1 },
  pills: { flexDirection: "row", gap: 8 },
  credit: { position: "absolute", right: 10, paddingHorizontal: 8, paddingVertical: 1, borderRadius: 9, backgroundColor: C.glass },
  creditText: { fontFamily: FONT.text, fontSize: 11, lineHeight: 16, color: C.soft },
  title: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, paddingBottom: 10 },
  words: { flex: 1, gap: 3 },
  big: { fontSize: 23, lineHeight: 28 },
  row: { minHeight: 48, justifyContent: "center", gap: 2, paddingHorizontal: 20, paddingVertical: 9 },
  who: { flexDirection: "row", alignItems: "center", gap: 7 },
  chain: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: C.white },
  chainName: { flex: 1, fontSize: 17, color: C.teal },
});
