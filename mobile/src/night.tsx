// The start screens: the night ground of the icon, one question, the search, and a few places to begin.
import type { ReactNode } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NIGHT, RADIUS, SPACE, TOUCH } from "../../shared/look.ts";
import { Icon } from "./icons.tsx";
import { Tile } from "./mark.tsx";
import { MAP_CREDIT, TABS } from "./stage.tsx";
import { BIG, C, GROW, N } from "./theme.ts";
import { LightBar, NightField, NightRound } from "./ui.tsx";

/** How far down the screen its top is, and its width over its height. tools/site/globes.ts draws them. */
const GLOBE = { top: 529 / 932, shape: 1290 / 1209 };

interface Props {
  title: string;
  text: string;
  hint: string;
  onFind: () => void;
  onAbout: () => void;
  /** The still globe behind it, drawn by the site for a phone. */
  globe: number;
  /** Said in place of everything under the text. */
  say?: ReactNode;
  children: ReactNode;
  foot: string;
}

export function NightPage({ title, text, hint, onFind, onAbout, globe, say, children, foot }: Props) {
  const { top, bottom } = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  return (
    <View style={N.page}>
      <LightBar />
      {/* Large words reach down over it, and its lines would run through them. */}
      {fontScale <= BIG && <Image source={globe} accessible={false} style={{ position: "absolute", left: 0, top: height * GLOBE.top, width, height: width / GLOBE.shape }} />}
      <ScrollView contentContainerStyle={{ minHeight: height, paddingTop: top + 12, paddingBottom: bottom + TABS + 16, paddingHorizontal: SPACE.pad, gap: 16 }}>
        <View style={s.bar}><View style={s.name}>{Tile && <Tile size={30} />}<Text style={[N.bold, s.brand]}>Pinpoints</Text></View><NightRound icon="info" label="About and credits" onPress={onAbout} /></View>
        <Text accessibilityRole="header" maxFontSizeMultiplier={GROW} style={N.title}>{title}</Text>
        <Text style={N.text}>{text}</Text>
        {say ? <View style={s.say}>{say}</View> : <><NightField hint={hint} onPress={onFind} />{children}</>}
        <Text style={[N.fine, s.foot]}>{foot} Map: {MAP_CREDIT}</Text>
      </ScrollView>
    </View>
  );
}

export interface Pick { key: string; name: string; right: string; onPress: () => void }
/** Places to begin, each with how much is there, or its airports. */
export const NightChips = ({ all }: { all: Pick[] }) => (
  <View style={s.chips}>
    {all.map((c) => (
      <Pressable key={c.key} accessibilityRole="button" accessibilityLabel={`${c.name}, ${c.right}`} onPress={c.onPress} style={({ pressed }) => [N.chip, s.chip, pressed && { opacity: 0.6 }]}>
        <Text style={N.bold}>{c.name}<Text style={N.text}>  {c.right}</Text></Text>
      </Pressable>
    ))}
  </View>
);

/** Something to do that fills a line, such as finding what is near. */
export function NightRow({ icon, kind, name, label, right, onPress }: { icon: Parameters<typeof Icon>[0]["name"]; kind?: string; name: ReactNode; label: string; right?: string; onPress: () => void }) {
  // Beside the name there is no room for it at the large text sizes.
  const under = useWindowDimensions().fontScale > BIG;
  const end = !!right && <Text style={N.bold}>{right}</Text>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [N.chip, s.row, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={18} color={NIGHT.ink} />
      <View style={s.words}>{!!kind && <Text style={N.fine}>{kind}</Text>}{typeof name === "string" ? <Text style={N.bold}>{name}</Text> : name}{under && end}</View>
      {!under && end}
    </Pressable>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  name: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  brand: { fontSize: 20, lineHeight: 26 },
  say: { borderRadius: RADIUS.panel, backgroundColor: C.panel },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.gap },
  chip: { minHeight: TOUCH, justifyContent: "center", paddingHorizontal: 14, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, borderRadius: RADIUS.row, paddingHorizontal: 16, paddingVertical: 9 },
  words: { flex: 1, gap: 1 },
  /** The globe shows through a little, but its lights stay out of the small print. */
  foot: { marginTop: "auto", paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADIUS.chip, overflow: "hidden", textAlign: "center", backgroundColor: `${NIGHT.ground}e0` },
});
