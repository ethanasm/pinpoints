// Small pieces that every screen uses.
import type { SFSymbol } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { chainColor, type ChainId } from "../../shared/chains.ts";
import { Icon } from "./icons.tsx";
import { C, T } from "./theme.ts";

export const Swatch = ({ chain }: { chain: ChainId }) => <View style={[s.swatch, { backgroundColor: chainColor(chain) }]} />;

const pressed = ({ pressed: down }: { pressed: boolean }) => down && s.down;

export const Round = ({ icon, label, onPress }: { icon: SFSymbol; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={(state) => [s.round, T.shadow, pressed(state)]}><Icon name={icon} /></Pressable>
);

export const Pill = ({ children, on, onPress }: { children: string; on: boolean; onPress: () => void }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={children} accessibilityState={{ selected: on }} onPress={onPress} style={(state) => [s.pill, on && s.pillOn, pressed(state)]}>
    <Text style={[T.bold, s.pillText, on && { color: C.teal }]} numberOfLines={1}>{children}</Text><Icon name="chevron.down" size={11} color={on ? C.teal : C.ink} />
  </Pressable>
);

export const Button = ({ children, icon, quiet, link, onPress, style }: { children: string; icon?: SFSymbol; quiet?: boolean; link?: boolean; onPress: () => void; style?: StyleProp<ViewStyle> }) => (
  <Pressable accessibilityRole={link ? "link" : "button"} accessibilityLabel={children} onPress={onPress} style={(state) => [s.button, quiet && s.quiet, pressed(state), style]}>{icon && <Icon name={icon} size={18} color={quiet ? C.teal : C.white} />}<Text style={[T.bold, { flexShrink: 1, color: quiet ? C.ink : C.white, textAlign: "center" }]}>{children}</Text></Pressable>
);

/** A field that opens the search rather than being typed in. */
export const FieldButton = ({ text, hint, action = "Change", onPress, style }: { text?: string; hint: string; action?: string; onPress: () => void; style?: StyleProp<ViewStyle> }) => (
  <Pressable accessibilityRole="search" accessibilityLabel={text ? `${text}. ${hint}` : hint} testID="field" onPress={onPress} style={(state) => [s.field, pressed(state), style]}>
    <Icon name="magnifyingglass" />
    <Text style={[text ? T.bold : T.text, s.fieldText, !text && { color: C.soft }]} numberOfLines={1}>{text || hint}</Text>
    {!!text && <Text style={[T.bold, { color: C.teal }]}>{action}</Text>}
  </Pressable>
);

export const Say = ({ title, children }: { title: string; children?: ReactNode }) => <View style={s.say} accessibilityLiveRegion="polite"><Text style={T.text}>{title}</Text>{children}</View>;

const s = StyleSheet.create({
  swatch: { width: 11, height: 11, borderRadius: 6 },
  down: { opacity: 0.6 },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.glass, alignItems: "center", justifyContent: "center" },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, maxWidth: 210, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, borderColor: C.edge, backgroundColor: C.white },
  pillOn: { borderColor: C.teal, backgroundColor: C.tint },
  pillText: { fontSize: 15, flexShrink: 1 },
  button: { flexDirection: "row", gap: 10, minHeight: 48, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 24, borderWidth: 1.5, borderColor: C.teal, backgroundColor: C.teal, alignItems: "center", justifyContent: "center" },
  quiet: { borderColor: C.edge, backgroundColor: C.white },
  field: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 18, borderRadius: 26, backgroundColor: C.glass },
  fieldText: { flex: 1, fontSize: 17 },
  say: { padding: 20, gap: 14 },
});
