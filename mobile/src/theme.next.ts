// The new look's colours, in place of theme.ts when the app is bundled with PINPOINTS_NEXT=1 (metro.config.js). Nobody gets it yet.
// `././` is the old file itself. theme.ts already takes most of them from shared/look.next.ts then. This is what it has of its own.
import { DynamicColorIOS, StyleSheet, type ColorValue, type TextStyle, type ViewStyle } from "react-native";
import { DARK, LIGHT } from "../../shared/look.next.ts";
import * as now from "././theme.ts";

export * from "././theme.ts";

const both = (light: string, dark: string) => DynamicColorIOS({ light, dark });

export const C: Record<keyof typeof now.C, ColorValue> = {
  ...now.C,
  // Coral alone is too pale on white.
  coral: both(LIGHT["saved-heart"], DARK["saved-heart"]),
  glass: both("rgba(255,255,255,0.95)", "rgba(12,33,38,0.95)"),
  shade: both("rgba(6,30,36,0.45)", "rgba(0,8,10,0.6)"),
  busy: both("rgba(255,255,255,0.6)", "rgba(12,33,38,0.6)"),
  warn: both(LIGHT.warn, DARK.warn), warnIcon: both(LIGHT["warn-ink"], DARK["warn-ink"]),
};

/** Counts and distances under each other line up. */
const numbers = { fontVariant: ["tabular-nums", "lining-nums"] } satisfies TextStyle;
export const T: typeof now.T = { ...now.T, ...StyleSheet.create({ text: { ...now.T.text, ...numbers }, bold: { ...now.T.bold, ...numbers }, sub: { ...now.T.sub, ...numbers }, part: { ...now.T.part, ...numbers } }) };

export const NEXT: boolean = true;
export const FACTS: ViewStyle = { paddingHorizontal: 14, paddingVertical: 12, borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 16, borderColor: both(LIGHT["ivory-line"], DARK["ivory-line"]), backgroundColor: both(LIGHT.ivory, DARK.ivory) };

/** The start screens' chip on their new ground. */
export const N: typeof now.N = { ...now.N, ...StyleSheet.create({ chip: { ...now.N.chip, backgroundColor: "#23383c" } }) };
