// The start screen of the Flights and Trains tabs.
import type { SFSymbol } from "expo-symbols";
import { useEffect, useState, type ReactNode } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { STILL } from "../../../shared/featured.ts";
import { Icon } from "../icons.tsx";
import { TABS } from "../stage.tsx";
import { C, T } from "../theme.ts";
import { FieldButton, Round } from "../ui.tsx";

interface Props {
  title: string;
  text: string;
  hint: string;
  onFind: () => void;
  onAbout: () => void;
  /** Said in place of everything under the field. */
  say?: ReactNode;
  examples: { icon: SFSymbol; kind: string; title: string; onPress: () => void }[];
  /** Whether the data is still being read, so there is nothing to show yet. */
  loading: boolean;
  tiles: ReactNode;
  foot: string;
}

export function SideStart({ title, text, hint, onFind, onAbout, say, examples, loading, tiles, foot }: Props) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <ScrollView style={s.page} contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + TABS + 16, paddingHorizontal: 20, gap: 14 }}>
      <View style={s.bar}><Text style={[T.head, s.brand]}>Pinpoints</Text><Round icon="info" label="About and credits" onPress={onAbout} /></View>
      <Text accessibilityRole="header" style={[T.head, s.title]}>{title}</Text>
      <Text style={T.text}>{text}</Text>
      {say ?? (
        <>
          <FieldButton hint={hint} onPress={onFind} style={s.field} />
          {!!examples.length && (
            <View>
              <Text style={T.sub}>For example</Text>
              {examples.map((e) => (
                <Pressable key={e.title} accessibilityRole="button" accessibilityLabel={`${e.kind}, ${e.title}`} onPress={e.onPress} style={({ pressed }) => [s.example, pressed && { opacity: 0.6 }]}>
                  <Icon name={e.icon} size={18} /><Text style={[T.sub, s.kind]}>{e.kind}</Text><Text style={[T.bold, s.name]}>{e.title}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Text accessibilityRole="header" style={[T.head, s.section]}>A few to start with</Text>
          {loading && <Text style={T.sub} accessibilityLiveRegion="polite">Loading…</Text>}
          <View style={s.grid}>{tiles}</View>
          <Text style={[T.sub, s.foot]}>{foot}</Text>
        </>
      )}
    </ScrollView>
  );
}

export interface Drawing {
  path: string;
  dots: [x: number, y: number][];
  home: [x: number, y: number] | undefined;
}

/** What to draw over each still, worked out one at a time so that the screen never waits for all of them. */
export function useDrawings<N, V extends { id: string }>(net: N | undefined, views: V[], draw: (net: N, view: V) => Drawing): Record<string, Drawing> {
  const [made, setMade] = useState<{ net: N | undefined; all: Record<string, Drawing> }>({ net: undefined, all: {} });
  useEffect(() => {
    if (!net) return;
    const next = made.net === net ? views.find((v) => !made.all[v.id]) : views[0];
    if (!next) return;
    const timer = setTimeout(() => setMade((was) => ({ net, all: { ...(was.net === net && was.all), [next.id]: draw(net, next) } })), 20);
    return () => clearTimeout(timer);
  }, [net, made]);
  return made.net === net ? made.all : {};
}

/** A still map with routes drawn on it. `wide` is for a whole network, which has many more of them. */
export const Tile = ({ image, name, right, drawing, wide, onPress }: { image: number; name: string; right: string; drawing: Drawing | undefined; wide: boolean; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${right}`} disabled={!drawing} onPress={onPress} style={({ pressed }) => [s.card, pressed && { opacity: 0.6 }]}>
    <View style={s.still}>
      <Image source={image} style={s.image} accessible={false} />
      {drawing && (
        <Svg viewBox={`0 0 ${STILL.width} ${STILL.height}`} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
          <Path d={drawing.path} fill="none" stroke={C.teal} strokeWidth={wide ? 0.6 : 0.9} strokeOpacity={wide ? 0.35 : 0.5} />
          <Path d={drawing.dots.map(([x, y]) => round(x, y, wide ? 1.6 : 2.2)).join("")} fill={C.teal} stroke={C.white} strokeWidth={0.7} />
          {drawing.home && <Circle cx={drawing.home[0]} cy={drawing.home[1]} r={5} fill={C.ink} stroke={C.white} strokeWidth={1.5} />}
        </Svg>
      )}
    </View>
    <Text style={[T.bold, s.under]}>{name}</Text>
    <Text style={T.sub}>{right}</Text>
  </Pressable>
);

/** A circle as part of a path, since hundreds of circles of their own are slow. */
const round = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const s = StyleSheet.create({
  page: { backgroundColor: C.white },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { fontSize: 26, color: C.teal },
  title: { fontSize: 33, lineHeight: 39 },
  field: { minHeight: 56, borderRadius: 28, borderWidth: 1.5, borderColor: C.edge, backgroundColor: C.white },
  example: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46 },
  kind: { width: 78 },
  name: { flex: 1 },
  section: { fontSize: 20, marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 18 },
  card: { width: "48%" },
  still: { height: 104, borderRadius: 18, overflow: "hidden", backgroundColor: C.ground },
  image: { width: "100%", height: "100%" },
  under: { marginTop: 7 },
  foot: { marginTop: 8 },
});
