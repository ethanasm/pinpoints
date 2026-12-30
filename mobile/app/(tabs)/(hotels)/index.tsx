// The start screen.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FEATURED } from "../../../../shared/featured.ts";
import { Data } from "../../../../web/src/data.ts";
import { hotels } from "../../../../web/src/text.ts";
import { hotelSource, useStore } from "../../../src/store.ts";
import { C, T } from "../../../src/theme.ts";
import { Button, FieldButton, Round, Say } from "../../../src/ui.tsx";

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
  const { top, bottom } = useSafeAreaInsets();
  useFocusEffect(useCallback(hotelSource.takeNewer, []));
  const places = data instanceof Data ? FEATURED.flatMap(({ id }) => data.place(id) ?? []) : [];
  return (
    <ScrollView style={s.page} contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 76, paddingHorizontal: 20, gap: 16 }}>
      <View style={s.bar}><Text style={[T.head, s.brand]}>Pinpoints</Text><Round icon="info" label="About and credits" onPress={() => router.push("/about")} /></View>
      <Text accessibilityRole="header" style={[T.head, s.title]}>Where are you headed?</Text>
      <FieldButton hint="Region, island or city" onPress={() => router.push("/find")} style={s.field} />
      {data === "failed" && <Say title="We couldn't read the list of hotels."><Button quiet onPress={() => void hotelSource.load()}>Try again</Button></Say>}
      {!!places.length && <Text accessibilityRole="header" style={[T.head, s.section]}>Places to try</Text>}
      <View style={s.grid}>
        {places.map((place) => (
          <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={`${place.name}, ${hotels(place.count)}`} onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })} style={({ pressed }) => [s.card, pressed && { opacity: 0.6 }]}>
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
  section: { fontSize: 20, marginTop: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 18 },
  card: { width: "48%" },
  still: { width: "100%", height: 104, borderRadius: 18 },
});
