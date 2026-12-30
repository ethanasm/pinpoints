// Credits. The sources' terms ask for most of these, so keep them in step with NOTICE.md and the site's about.tsx.
import { useRouter } from "expo-router";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Data } from "../../../../web/src/data.ts";
import { day } from "../../../../web/src/text.ts";
import { useStore } from "../../../src/store.ts";
import { C, T } from "../../../src/theme.ts";
import { Round } from "../../../src/ui.tsx";

const Out = ({ to, children }: { to: string; children: string }) => <Text accessibilityRole="link" style={s.link} onPress={() => void Linking.openURL(to)}>{children}</Text>;
const Head = ({ children }: { children: string }) => <Text accessibilityRole="header" style={[T.head, s.head]}>{children}</Text>;

export default function About() {
  const router = useRouter();
  const { data } = useStore();
  const { top, bottom } = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: C.white }} contentContainerStyle={{ paddingTop: top + 8, paddingBottom: bottom + 84, paddingHorizontal: 20, gap: 10 }}>
      <View style={s.bar}><Round icon="chevron.left" label="Back" onPress={() => router.back()} /></View>
      <Text accessibilityRole="header" style={[T.head, s.title]}>About Pinpoints</Text>
      <Text style={T.text}>A free map of the hotels that belong to seven chains. The list is on your phone and refreshes about once a week{data instanceof Data ? `. This one is from ${day(data.built)}` : ""}. It can still miss a hotel, or show one that has closed or changed hands, so check with the hotel before you book.</Text>
      <Text style={T.text}>Pinpoints is not affiliated with, sponsored by or endorsed by any hotel company. Their names belong to their owners and are used only to say which hotels are shown.</Text>
      <Head>Where the hotels come from</Head>
      <Text style={T.text}><Out to="https://www.alltheplaces.xyz/">All The Places</Out> (CC0)</Text>
      <Text style={T.text}><Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out>, places (CDLA Permissive 2.0). Includes Foursquare data: Copyright 2024 Foursquare Labs, Inc. All rights reserved. (Apache 2.0)</Text>
      <Text style={T.text}>Four Seasons and Rosewood were checked by hand.</Text>
      <Head>Where the places come from</Head>
      <Text style={T.text}><Out to="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</Out>, <Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out> (<Out to="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</Out>)</Text>
      <Text style={T.text}>geoBoundaries, Esri Community Maps contributors and Land Information New Zealand (CC BY 4.0)</Text>
      <Text style={T.text}>© Microsoft, Maps Entity Variant Names (ODbL)</Text>
      <Head>The map</Head>
      <Text style={T.text}><Out to="https://openfreemap.org/">OpenFreeMap</Out>, <Out to="https://www.openmaptiles.org/">© OpenMapTiles</Out>, data from <Out to="https://www.openstreetmap.org/copyright">OpenStreetMap</Out>, drawn by <Out to="https://maplibre.org/">MapLibre</Out></Text>
      <Text style={T.text}>What was changed, and how to reuse it: <Out to="https://github.com/ethanasm/pinpoints/blob/main/NOTICE.md">licenses and credits</Out>.</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row" },
  title: { fontSize: 29, marginTop: 8 },
  head: { fontSize: 19, marginTop: 12 },
  link: { color: C.teal, textDecorationLine: "underline" },
});
