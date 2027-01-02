// The search every side has. The keyboard is up as soon as it opens.
import { useRouter } from "expo-router";
import { useDeferredValue, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "./icons.tsx";
import { BRAND, RADIUS } from "../../shared/look.ts";
import { C, T } from "./theme.ts";
import { Say } from "./ui.tsx";

interface Props<H> {
  hint: string;
  label: string;
  /** What to offer for a text. Keep it with useCallback. */
  find: (query: string) => H[];
  keyOf: (hit: H) => string;
  row: (hit: H, query: string, found: H[]) => ReactElement;
  onPick: (hit: H) => void;
  /** What to try when nothing is found. */
  advice: string;
  /** Whether what it searches is still being read. */
  busy?: boolean;
  /** What is already picked, under the box. */
  picked?: ReactNode;
  /** Over the rows, before anything is typed. */
  before?: string;
}

export function Finder<H>({ hint, label, find, keyOf, row, onPick, advice, before, picked, busy }: Props<H>) {
  const router = useRouter();
  const { top } = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  // Finding takes a moment, and typing shouldn't wait for it.
  const asked = useDeferredValue(query).trim();
  const found = useMemo(() => find(asked), [find, asked]);
  const behind = asked !== query.trim();
  const first = () => { const [hit] = behind ? find(query.trim()) : found; if (hit) onPick(hit); };
  return (
    <View style={[s.page, { paddingTop: top + 8 }]}>
      <View style={s.bar}>
        <View style={s.field}>
          <Icon name="magnifyingglass" />
          <TextInput autoFocus testID="query" value={query} onChangeText={setQuery} placeholder={hint} placeholderTextColor={C.soft} accessibilityLabel={label} autoCorrect={false} autoCapitalize="words" returnKeyType="search" clearButtonMode="while-editing" enablesReturnKeyAutomatically onSubmitEditing={first} style={[T.text, s.input]} />
        </View>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.back()} style={s.cancel}><Text style={[T.bold, { color: C.deep }]}>Cancel</Text></Pressable>
      </View>
      {picked}
      <FlatList data={found} keyExtractor={keyOf} renderItem={({ item }) => row(item, asked, found)} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
        ListHeaderComponent={!asked && !!before && found.length ? <Text style={[T.sub, s.before]}>{before}</Text> : undefined}
        ListEmptyComponent={busy ? <Say title="Loading…" /> : asked && !behind ? <Say title={`We couldn't find “${asked}”. ${advice}`} /> : undefined} />
    </View>
  );
}

/** One thing found: its name, what it is, and a count. */
export const FoundRow = ({ name, sub, right, label, off = false, onPress }: { name: ReactNode; sub: string; right: string; label: string; /** Nothing to pick, such as a place that is there already. */ off?: boolean; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={[label, sub, right].filter(Boolean).join(", ")} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.hover }]}>
    <View style={s.words}><Text style={T.text}>{name}</Text>{!!sub && <Text style={T.sub}>{sub}</Text>}</View>
    <Text style={T.sub}>{right}</Text>
  </Pressable>
);

/** An airport, town or airline that is already picked. A tap drops it. */
export const Chip = ({ name, onDrop }: { name: string; onDrop: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${name}`} hitSlop={4} onPress={onDrop} style={({ pressed }) => [s.chip, pressed && { opacity: 0.6 }]}><Text style={[T.bold, s.chipText]} numberOfLines={1}>{name}</Text><Icon name="xmark" size={12} /></Pressable>
);
export const Chips = ({ children }: { children: ReactNode }) => <View style={s.chips}>{children}</View>;

const s = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, maxWidth: "85%", paddingHorizontal: 14, borderRadius: RADIUS.chip, backgroundColor: C.tint },
  chipText: { flexShrink: 1, fontSize: 15 },
  page: { flex: 1, backgroundColor: C.panel },
  bar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  field: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: 16, borderRadius: RADIUS.field, borderWidth: 2, borderColor: BRAND.coral },
  input: { flex: 1, fontSize: 17, lineHeight: undefined, paddingVertical: 12 },
  cancel: { minHeight: 44, justifyContent: "center" },
  before: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 20, paddingVertical: 9 },
  words: { flex: 1, gap: 1 },
});
