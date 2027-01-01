// The parts of a list on the Flights and Trains tabs.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { CHAINS, chainColor, type ChainId } from "../../../shared/chains.ts";
import { shortChain } from "../../../web/src/filter.ts";
import { Icon } from "../icons.tsx";
import { RADIUS } from "../../../shared/look.ts";
import { BIG, C, FACTS, GROW, T } from "../theme.ts";
import { Button, Swatch } from "../ui.tsx";

export interface RowWords {
  name: string;
  /** After the name, such as an airport's code. */
  tag?: string;
  sub?: string;
  right?: string;
  under?: string;
  strong?: boolean;
}

/** In large text the right side goes under the name: beside it, a word such as "destinations" breaks in two. */
export const Row = ({ name, tag, sub, right, under, strong, onPress }: RowWords & { onPress: () => void }) => {
  const big = useWindowDimensions().fontScale > BIG;
  return <Pressable testID="row" accessibilityRole="button" accessibilityLabel={[name, tag, sub, right, under].filter(Boolean).join(", ")} onPress={onPress} style={({ pressed }) => [s.row, big && s.stacked, pressed && { backgroundColor: C.hover }]}>
    <View style={[s.words, big && s.whole]}>
      <Text style={T.bold}>{name}{!!tag && <Text style={T.sub}>  {tag}</Text>}</Text>
      {!!sub && <Text style={T.sub}>{sub}</Text>}
    </View>
    {(!!right || !!under) && <View style={[s.right, big && s.below]}>{!!right && <Text style={strong ? T.bold : T.sub}>{right}</Text>}{!!under && <Text style={T.sub}>{under}</Text>}</View>}
  </Pressable>;
};

export const Head = ({ text, right }: { text: string; right?: string | undefined }) => {
  const big = useWindowDimensions().fontScale > BIG;
  return <View style={[s.head, big && s.stacked]}><Text accessibilityRole="header" style={[T.part, s.headText]}>{text}</Text>{!!right && <Text style={T.sub}>{right}</Text>}</View>;
};

export const Empty = ({ text, children }: { text?: string; children?: ReactNode }) => <View style={s.empty}>{!!text && <Text style={T.text}>{text}</Text>}{children}</View>;

export const Note = ({ title, text }: { title: string; text: string }) => (
  <View style={s.note}><Icon name="exclamationmark.triangle.fill" size={18} color={C.warnIcon} /><Text style={[T.text, s.noteText]}><Text style={T.bold}>{title}</Text> {text}</Text></View>
);

/** Two or three lists of the same place, one shown. */
export const Segments = <K extends string>({ now, all, onPick }: { now: K; all: [key: K, name: string][]; onPick: (key: K) => void }) => (
  <View style={s.segments} accessibilityRole="tablist">
    {all.map(([key, name]) => (
      <Pressable key={key} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: key === now }} onPress={() => onPick(key)} style={[s.segment, key === now && s.on]}><Text maxFontSizeMultiplier={GROW} style={[T.bold, s.segmentText, key === now && { color: C.deep }]}>{name}</Text></Pressable>
    ))}
  </View>
);

/** The hotels where a route ends, by chain, each a way to them. */
export const Nearby = ({ title, near, chain, button, foot, onOpen }: { title: string; near: number[]; chain: ChainId | ""; button: string; foot?: string; onOpen: (chain: ChainId | "") => void }) => (
  <View style={s.nearby}>
    <View style={[s.nearbyBox, FACTS]}>
      <Text accessibilityRole="header" style={[T.head, s.nearbyTitle]}>{title}</Text>
      <View style={s.chips}>
        {CHAINS.map((c, i) => !!near[i] && (
          <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${c.name}, ${near[i]} ${near[i] === 1 ? "hotel" : "hotels"}`} onPress={() => onOpen(c.id)} style={({ pressed }) => [s.chip, c.id === chain && { borderColor: chainColor(c.id) }, pressed && { opacity: 0.6 }]}>
            <Swatch chain={c.id} /><Text style={T.text}>{shortChain(c.id)}</Text><Text style={T.bold}>{near[i]!.toLocaleString("en-US")}</Text>
          </Pressable>
        ))}
      </View>
      <Button onPress={() => onOpen(chain)}>{button}</Button>
      {!!foot && <Text style={T.sub}>{foot}</Text>}
    </View>
  </View>
);

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 20, paddingVertical: 9 },
  words: { flex: 1, gap: 1 },
  stacked: { flexDirection: "column", alignItems: "stretch", justifyContent: "center", gap: 1 },
  whole: { flex: 0 },
  below: { alignItems: "flex-start", maxWidth: "100%" },
  right: { alignItems: "flex-end", gap: 1, maxWidth: "46%" },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 4, backgroundColor: C.panel },
  headText: { flexShrink: 1 },
  empty: { paddingHorizontal: 20, paddingVertical: 10, gap: 14 },
  note: { flexDirection: "row", gap: 10, marginHorizontal: 20, marginVertical: 8, padding: 14, borderRadius: 16, backgroundColor: C.warn },
  noteText: { flex: 1, fontSize: 15 },
  segments: { flexDirection: "row", marginHorizontal: 20, marginVertical: 6, padding: 3, borderRadius: RADIUS.button, backgroundColor: C.tint },
  segment: { flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  on: { backgroundColor: C.panel, ...T.shadow, shadowOpacity: 0.12, shadowRadius: 4 },
  segmentText: { fontSize: 15 },
  nearby: { paddingHorizontal: 20, paddingTop: 22 },
  nearbyBox: { gap: 12 },
  nearbyTitle: { fontSize: 19 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 44, paddingHorizontal: 14, borderRadius: RADIUS.chip, borderWidth: 1.5, borderColor: C.tint, backgroundColor: C.tint },
});
