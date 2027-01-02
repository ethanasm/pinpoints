// Small pieces that every screen uses.
import type { SFSymbol } from "expo-symbols";
import { useIsFocused } from "expo-router";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { chainColor, type ChainId } from "../../shared/chains.ts";
import { Icon } from "./icons.tsx";
import { FieldMark } from "./mark.tsx";
import { BRAND, NIGHT, RADIUS, TOUCH } from "../../shared/look.ts";
import { BIG, C, GROW, T } from "./theme.ts";

export const Swatch = ({ chain, night }: { chain: ChainId; /** On the dark ground of a start screen. */ night?: boolean }) => <View style={[s.swatch, night && { borderColor: NIGHT.soft }, { backgroundColor: chainColor(chain) }]} />;

const pressed = ({ pressed: down }: { pressed: boolean }) => down && s.down;

/** A light clock and battery, for a screen that is dark whatever the phone is set to. Only while it is the one in front. */
export function LightBar() {
  const front = useIsFocused();
  useEffect(() => {
    if (!front) return;
    dark += 1;
    told.forEach((tell) => tell());
    return () => { dark -= 1; told.forEach((tell) => tell()); };
  }, [front]);
  return null;
}
let dark = 0;
const told = new Set<() => void>();
/** For the outermost stack, the only place where iOS asks: it ignores <StatusBar> under a stack, and doesn't look inside the tabs. */
export const useDarkInFront = () => useSyncExternalStore((tell) => { told.add(tell); return () => told.delete(tell); }, () => dark > 0);

export const Round = ({ icon, label, onPress }: { icon: SFSymbol; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={(state) => [s.round, T.shadow, pressed(state)]}><Icon name={icon} /></Pressable>
);

export const Pill = ({ children, on, onPress }: { children: string; on: boolean; onPress: () => void }) => {
  const big = useWindowDimensions().fontScale > BIG;
  return <Pressable accessibilityRole="button" accessibilityLabel={children} accessibilityState={{ selected: on }} onPress={onPress} style={(state) => [s.pill, big && { maxWidth: "100%" }, on && s.pillOn, pressed(state)]}>
    <Text maxFontSizeMultiplier={GROW} style={[T.bold, s.pillText, on && { color: C.on }]} numberOfLines={1}>{children}</Text><Icon name="chevron.down" size={11} color={on ? C.on : C.soft} />
  </Pressable>;
};

export const Button = ({ children, label = children, icon, quiet, link, onPress, style }: { children: string; /** What a screen reader says, where that is more. */ label?: string; icon?: SFSymbol; quiet?: boolean; link?: boolean; onPress: () => void; style?: StyleProp<ViewStyle> }) => (
  <Pressable accessibilityRole={link ? "link" : "button"} accessibilityLabel={label} onPress={onPress} style={(state) => [s.button, quiet && s.quiet, pressed(state), style]}>{icon && <Icon name={icon} size={18} color={quiet ? C.deep : C.on} />}<Text style={[T.bold, { flexShrink: 1, color: quiet ? C.ink : C.on, textAlign: "center" }]}>{children}</Text></Pressable>
);

/** A field that opens the search rather than being typed in. In large text the name gets the room of the word at its end. */
export const FieldButton = ({ text, hint, action = "Change", onPress, style }: { text?: string; hint: string; action?: string; onPress: () => void; style?: StyleProp<ViewStyle> }) => {
  const big = useWindowDimensions().fontScale > BIG;
  return <Pressable accessibilityRole="search" accessibilityLabel={text ? `${text}. ${hint}` : hint} testID="field" onPress={onPress} style={(state) => [s.field, pressed(state), style]}>
    <FieldMark />
    <Text maxFontSizeMultiplier={GROW} style={[text ? T.bold : T.text, s.fieldText, !text && { color: C.soft }]} numberOfLines={1}>{text || hint}</Text>
    {!!text && !big && <Text style={[T.bold, { color: C.deep }]}>{action}</Text>}
  </Pressable>;
};

/** The search on a start screen, light on the dark ground. */
export const NightField = ({ hint, onPress }: { hint: string; onPress: () => void }) => (
  <Pressable accessibilityRole="search" accessibilityLabel={hint} testID="field" onPress={onPress} style={(state) => [s.field, s.nightField, pressed(state)]}>
    <Icon name="magnifyingglass" color={BRAND.teal} /><Text maxFontSizeMultiplier={GROW} style={[T.text, s.fieldText, { color: "#4f666a" }]} numberOfLines={1}>{hint}</Text>
  </Pressable>
);
export const NightRound = ({ icon, label, onPress }: { icon: SFSymbol; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={(state) => [s.round, s.nightRound, pressed(state)]}><Icon name={icon} color={NIGHT.ink} /></Pressable>
);

export const Say = ({ title, children }: { title: string; children?: ReactNode }) => <View style={s.say} accessibilityLiveRegion="polite"><Text style={T.text}>{title}</Text>{children}</View>;

const s = StyleSheet.create({
  swatch: { width: 11, height: 11, borderRadius: 6, borderWidth: 1, borderColor: C.rim },
  down: { opacity: 0.6 },
  round: { width: 48, height: 48, borderRadius: RADIUS.button, backgroundColor: C.glass, alignItems: "center", justifyContent: "center" },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: TOUCH, maxWidth: 210, paddingHorizontal: 14, borderRadius: RADIUS.chip, backgroundColor: C.glass },
  pillOn: { backgroundColor: C.deep },
  pillText: { fontSize: 15, flexShrink: 1 },
  button: { flexDirection: "row", gap: 10, minHeight: 48, paddingHorizontal: 20, paddingVertical: 10, borderRadius: RADIUS.button, backgroundColor: C.deep, alignItems: "center", justifyContent: "center" },
  quiet: { backgroundColor: C.tint },
  field: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 18, borderRadius: RADIUS.field, backgroundColor: C.glass },
  fieldText: { flex: 1, fontSize: 17 },
  nightField: { minHeight: 58, backgroundColor: NIGHT.field },
  nightRound: { backgroundColor: NIGHT.chip },
  say: { padding: 20, gap: 14 },
});
