// The start screen.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FEATURED } from "../../../../shared/featured.ts";
import { Data } from "../../../../web/src/data.ts";
import { chainName } from "../../../../web/src/filter.ts";
import { hotels } from "../../../../web/src/text.ts";
import { named, yours } from "../../../src/mine.ts";
import { hotelSource, NEAR, setFilters, useMine, useStore } from "../../../src/store.ts";
import { C, T } from "../../../src/theme.ts";
import { Button, FieldButton, Round, Say, Swatch } from "../../../src/ui.tsx";

// Metro needs each one spelled out.
const STILLS: Record<string, number> = {
  "tuscany-it": require("../../../../web/public/places/tuscany-it.webp") as number,
  "los-cabos-mx-bcs": require("../../../../web/public/places/los-cabos-mx-bcs.webp") as number,
  "hawaii-island-us-hi": require("../../../../web/public/places/hawaii-island-us-hi.webp") as number,
  "maui-us-hi": require("../../../../web/public/places/maui-us-hi.webp") as number,
  "napa-valley": require("../../../../web/public/places/napa-valley.webp") as number,
  "vienna-at-9": require("../../../../web/public/places/vienna-at-9.webp") as number,
};

export default function Start() {
  const router = useRouter();
  const { data } = useStore();
  const own = useMine();
  // What was ticked in the last place doesn't carry over to one opened from here.
  const go = (to: "/find" | { pathname: "/place/[id]"; params: { id: string } }) => { setFilters(yours(own)); router.push(to); };
  const { top, bottom } = useSafeAreaInsets();
  useFocusEffect(useCallback(hotelSource.takeNewer, []));
  const places = data instanceof Data ? FEATURED.flatMap(({ id }) => data.place(id) ?? []) : [];
  return (
    <ScrollView style={s.page} contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 76, paddingHorizontal: 20, gap: 16 }}>
      <View style={s.bar}><Text style={[T.head, s.brand]}>Pinpoints</Text><Round icon="info" label="About and credits" onPress={() => router.push("/about")} /></View>
      <Text accessibilityRole="header" style={[T.head, s.title]}>Where are you headed?</Text>
      <FieldButton hint="Region, island or city" onPress={() => go("/find")} style={s.field} />
      {data !== "failed" && <Button icon="location.fill" style={s.near} onPress={() => go({ pathname: "/place/[id]", params: { id: NEAR } })}>Hotels near me</Button>}
      <Pressable accessibilityRole="button" accessibilityLabel={`${own?.length ? `Your programs: ${named(own)}` : "Showing every program"}. Change`} onPress={() => router.push("/programs")} style={({ pressed }) => [s.own, pressed && { opacity: 0.6 }]}>
        <View style={s.whose}>
          <Text style={T.sub}>{own?.length ? "Your programs" : "Showing"}</Text>
          <View style={s.chains}>{own?.length ? own.map((id) => <View key={id} style={s.chain}><Swatch chain={id} /><Text style={T.bold}>{chainName(id)}</Text></View>) : <Text style={T.bold}>Every program</Text>}</View>
        </View>
        <Text style={[T.bold, { color: C.teal }]}>Change</Text>
      </Pressable>
      {data === "failed" && <Say title="We couldn't read the list of hotels."><Button quiet onPress={() => void hotelSource.load()}>Try again</Button></Say>}
      {!!places.length && <Text accessibilityRole="header" style={[T.head, s.section]}>Places to try</Text>}
      <View style={s.grid}>
        {places.map((place) => (
          <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={`${place.name}, ${hotels(place.count)}`} onPress={() => go({ pathname: "/place/[id]", params: { id: place.id } })} style={({ pressed }) => [s.card, pressed && { opacity: 0.6 }]}>
            {STILLS[place.id] !== undefined && <Image source={STILLS[place.id]!} style={s.still} accessible={false} />}
            <Text style={[T.bold, { marginTop: 7 }]}>{place.name}</Text>
            <Text style={T.sub}>{hotels(place.count)}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { backgroundColor: C.white },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { fontSize: 26, color: C.teal },
  title: { fontSize: 33, lineHeight: 39 },
  field: { minHeight: 56, borderRadius: 28, borderWidth: 1.5, borderColor: C.edge, backgroundColor: C.white },
  near: { minHeight: 56, borderRadius: 28 },
  own: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 18, backgroundColor: C.tint },
  whose: { flex: 1, gap: 2 },
  chains: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 },
  chain: { flexDirection: "row", alignItems: "center", gap: 6 },
  section: { fontSize: 20, marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 18 },
  card: { width: "48%" },
  still: { width: "100%", height: 104, borderRadius: 18 },
});
