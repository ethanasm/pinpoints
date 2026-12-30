// The search. The keyboard is up as soon as it opens.
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Place } from "../../../../web/src/data.ts";
import { mark, search } from "../../../../web/src/search.ts";
import { hotels, placeLine } from "../../../../web/src/text.ts";
import { Icon } from "../../../src/icons.tsx";
import { useStore } from "../../../src/store.ts";
import { C, FONT, T } from "../../../src/theme.ts";
import { Say } from "../../../src/ui.tsx";

function Marked({ text, query }: { text: string; query: string }) {
  const [before, hit, after] = mark(text, query);
  return <Text style={T.text}>{before}<Text style={{ fontFamily: FONT.bold }}>{hit}</Text>{after}</Text>;
}

export default function Find() {
  const router = useRouter();
  const { index } = useStore();
  const { top } = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const asked = query.trim();
  const found = useMemo(() => search(index, asked, 20), [index, asked]);
  // Back to the place that was open, now showing this one, so that its map isn't left running behind another.
  // From the start screen, it takes this screen's place. Going back never lands on an old search.
  const pick = (place: Place) => router.dismissTo({ pathname: "/place/[id]", params: { id: place.id } });
  return (
    <View style={[s.page, { paddingTop: top + 8 }]}>
      <View style={s.bar}>
        <View style={s.field}>
          <Icon name="magnifyingglass" />
          <TextInput autoFocus testID="query" value={query} onChangeText={setQuery} placeholder="Region, island or city" placeholderTextColor={C.soft} accessibilityLabel="Search for a place" autoCorrect={false} autoCapitalize="words" returnKeyType="search" clearButtonMode="while-editing" enablesReturnKeyAutomatically onSubmitEditing={() => { if (found[0]) pick(found[0]); }} style={[T.text, s.input]} />
        </View>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.back()} style={s.cancel}><Text style={[T.bold, { color: C.teal }]}>Cancel</Text></Pressable>
      </View>
      <FlatList data={found} keyExtractor={(place) => place.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
        ListEmptyComponent={asked ? <Say title={`We couldn't find “${asked}”. Check the spelling, or try a larger area.`} /> : undefined}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}, ${placeLine(item, found)}, ${hotels(item.count)}`} onPress={() => pick(item)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.ground }]}>
            <View style={s.words}><Marked text={item.name} query={asked} /><Text style={T.sub}>{placeLine(item, found)}</Text></View>
            <Text style={T.sub}>{hotels(item.count)}</Text>
          </Pressable>
        )} />
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.white },
  bar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  field: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, borderRadius: 26, borderWidth: 1.5, borderColor: C.teal },
  input: { flex: 1, fontSize: 17, lineHeight: undefined, paddingVertical: 12 },
  cancel: { minHeight: 44, justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 20, paddingVertical: 9 },
  words: { flex: 1, gap: 1 },
});
