// The app's colours and type, from the values it shares with the site (shared/look.ts).
import { DynamicColorIOS, StyleSheet, useColorScheme, type ColorValue, type ViewStyle } from "react-native";
import { BRAND, DARK, LIGHT, NIGHT, RADIUS, SHADOW, TYPE, type Colors } from "../../shared/look.ts";

/** One that iOS changes by itself when the phone goes dark. */
const both = (light: string, dark: string): ColorValue => DynamicColorIOS({ light, dark });
const of = (name: keyof Colors) => both(LIGHT[name], DARK[name]);

export const C = {
  panel: of("panel"), ink: of("ink"), soft: of("soft"), line: of("line"), edge: of("edge"),
  /** Filled buttons, what is picked, and words that can be pressed. `on` is what stands on it. */
  deep: of("deep"), on: of("on"),
  tint: of("tint"), hover: of("hover"),
  /** Only for a heart that is filled. */
  coral: BRAND.coral,
  glass: both("rgba(255,255,255,0.95)", "rgba(15,52,58,0.95)"),
  /** Around the dot of a chain, as one is almost black. */
  rim: both("rgba(255,255,255,0)", "rgba(255,255,255,0.75)"),
  shade: both("rgba(6,35,42,0.45)", "rgba(0,0,0,0.6)"),
  busy: both("rgba(255,255,255,0.6)", "rgba(15,52,58,0.6)"),
  warn: both("#fdf3dc", "#3f3720"), warnIcon: both("#8a5a00", "#f2c879"),
};

/**
 * How far words grow that have to share one line, such as filters, tabs and titles. The lists under them grow all the
 * way. BIG is where a line has no room for a second thing beside its words.
 */
export const GROW = 1.6, BIG = 1.5;

/** For the map, which can't take a colour that changes by itself. */
export const useDark = () => useColorScheme() === "dark";

/** iOS knows an embedded font by the name inside the file, not by the file's own name. */
export const FONT = { head: "Gabarito-SemiBold", text: "Figtree-Medium", bold: "Figtree-SemiBold" };

export const T = StyleSheet.create({
  head: { fontFamily: FONT.head, color: C.ink },
  text: { fontFamily: FONT.text, color: C.ink, fontSize: TYPE.text, lineHeight: 21 },
  bold: { fontFamily: FONT.bold, color: C.ink, fontSize: TYPE.text, lineHeight: 20 },
  sub: { fontFamily: FONT.text, color: C.soft, fontSize: TYPE.small, lineHeight: 19 },
  /** Over a part of a list. */
  part: { fontFamily: FONT.bold, color: C.soft, fontSize: TYPE.small, lineHeight: 19 },
  shadow: { shadowColor: SHADOW.color, shadowOpacity: SHADOW.opacity, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
});

/** Whether this is the new look (theme.next.ts), for what differs in more than color. */
export const NEXT: boolean = false;
/** Around what is known about one place. Only the new look has a box for it. */
export const FACTS: ViewStyle = {};

/** The start screens, which are always dark teal. */
export const N = StyleSheet.create({
  page: { flex: 1, backgroundColor: NIGHT.ground },
  title: { fontFamily: FONT.head, color: NIGHT.ink, fontSize: 42, lineHeight: 44 },
  text: { fontFamily: FONT.text, color: NIGHT.soft, fontSize: TYPE.text, lineHeight: 21 },
  bold: { fontFamily: FONT.bold, color: NIGHT.ink, fontSize: TYPE.text, lineHeight: 20 },
  fine: { fontFamily: FONT.text, color: NIGHT.faint, fontSize: TYPE.fine, lineHeight: 18 },
  /** NIGHT.chip as it looks on the plain ground. Solid, because the lights of the globe would run into the words. */
  chip: { backgroundColor: "#285559", borderRadius: RADIUS.chip },
});
