// A map, the search over it, and the list in a panel that slides over both. Every results screen is one.
import { useNavigation, useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Sheet } from "./sheet.tsx";
import { TOUCH, TYPE } from "../../shared/look.ts";
import { Icon } from "./icons.tsx";
import { BIG, C, FONT, GROW, NEXT, T } from "./theme.ts";
import { FieldButton, Round } from "./ui.tsx";

const openOsm = () => void Linking.openURL("https://www.openstreetmap.org/copyright");

/** The tab bar floats over the bottom of the screen. */
export const TABS = 60;

/** Room under a list, so that its last row clears the tab bar. */
export const useListEnd = () => ({ paddingBottom: useSafeAreaInsets().bottom + TABS + 24 });

/** The screens with a map. */
const MAPS = new Set(["place/[id]", "show", "hotels", "near", "explore/show", "explore/hotels"]);

/** Whether another screen like this one has slid over it. A map takes a lot of memory, so only the top one keeps its own. */
function useCovered(): boolean {
  const navigation = useNavigation();
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    const top = () => { const state = navigation.getState(); return state?.routes[state.index]; };
    const own = top();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer);
      const now = top();
      if (now?.key === own?.key) setCovered(false);
      // Not before the new one is all the way in. The search in between leaves the map as it was.
      else if (now && MAPS.has(now.name)) timer = setTimeout(() => setCovered(true), 700);
    };
    const stop = navigation.addListener("state" as never, look);
    return () => { clearTimeout(timer); stop(); };
  }, [navigation]);
  return covered;
}

interface Props {
  /** What was searched, and what a tap on it does. */
  name: string;
  hint: string;
  /** The word at the end of the field. */
  action?: string;
  /** Left out where there is nothing else to search for. The name is then only a title. */
  onFind?: (() => void) | undefined;
  pills: ReactNode;
  /** Where the panel is: 0 covers the map, 1 is half way, 2 is almost all map. */
  at: number;
  onStop: (stop: number) => void;
  /** Gets how much of the map is covered from above and below. */
  map: (top: number, bottom: number) => ReactNode;
  credit?: string;
  onCredit?: () => void;
  head: ReactNode;
  children: ReactNode;
}

export function Stage({ name, hint, action, onFind, pills, at, onStop, map, credit = "", onCredit = openOsm, head, children }: Props) {
  const router = useRouter();
  const covered = useCovered();
  const { height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const under = insets.top + 8 + 52;
  // In large text the filters take a second row. The map sets its first view before they are measured, so it starts from a guess.
  const [filters, setFilters] = useState<number>(fontScale > BIG ? 2 * TOUCH + 8 : TOUCH);
  const stops: [number, number, number] = [under + 12, Math.round(height * 0.47), height - insets.bottom - TABS - 104];
  return (
    <View style={s.page}>
      {/* Under the panel, a screen reader would still find the pins. */}
      <View style={StyleSheet.absoluteFill} accessibilityElementsHidden={at === 0}>{!covered && map(under + filters + 16, height - stops[Math.max(1, at)]!)}</View>
      <View style={[s.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        <View style={s.bar}>
          <Round icon="chevron.left" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
          {onFind ? <FieldButton text={name} hint={hint} {...(action && { action })} onPress={onFind} style={[s.field, T.shadow]} />
            : <View style={[s.field, s.name, T.shadow]}><Text accessibilityRole="header" maxFontSizeMultiplier={GROW} style={T.bold} numberOfLines={1}>{name}</Text></View>}
        </View>
        {at > 0 && !!pills && <View style={s.pills} onLayout={(e) => setFilters(Math.max(TOUCH, Math.round(e.nativeEvent.layout.height)))}>{pills}</View>}
      </View>
      {at > 0 && !!credit && (
        <View style={[s.credit, { bottom: height - stops[at]! + 6 }]} pointerEvents="box-none">
          <Pressable accessibilityRole="link" hitSlop={10} onPress={onCredit} style={s.creditBox}><Text maxFontSizeMultiplier={1.5} style={s.creditText}>{credit}</Text></Pressable>
        </View>
      )}
      <Sheet stops={stops} at={at} onStop={onStop} height={height} head={head}>{children}</Sheet>
    </View>
  );
}

export const MAP_CREDIT = "OpenFreeMap © OpenMapTiles © OpenStreetMap";

interface HeadProps {
  title: string;
  sub?: string;
  /** What is behind it, such as the list that a hotel was opened from. Only the new look says so. */
  back?: { name: string; onPress: () => void } | undefined;
  children?: ReactNode;
}
/** What the panel shows, and a line under it. */
export const SheetHead = ({ title, sub, back, children }: HeadProps) => (
  <>
    {NEXT && back && (
      <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${back.name}`} hitSlop={{ top: 6, bottom: 2 }} onPress={back.onPress} style={({ pressed }) => [s.back, pressed && { opacity: 0.6 }]}>
        <Icon name="chevron.left" size={14} /><Text maxFontSizeMultiplier={GROW} style={[T.bold, s.backText]} numberOfLines={1}>{back.name}</Text>
      </Pressable>
    )}
    <View style={s.title}>
      <View style={s.words}>
        <Text accessibilityRole="header" testID="title" maxFontSizeMultiplier={GROW} style={[T.head, s.big]} numberOfLines={5}>{title}</Text>
        {!!sub && <Text style={T.sub}>{sub}</Text>}
      </View>
      {children}
    </View>
  </>
);

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.tint },
  top: { position: "absolute", left: 16, right: 16, gap: 10 },
  bar: { flexDirection: "row", alignItems: "center", gap: 10 },
  field: { flex: 1 },
  name: { minHeight: 52, justifyContent: "center", paddingHorizontal: 18, borderRadius: 26, backgroundColor: C.glass },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  credit: { position: "absolute", left: 10, right: 10, alignItems: "flex-end" },
  creditBox: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: 9, backgroundColor: C.glass },
  creditText: { fontFamily: FONT.text, fontSize: 11, lineHeight: 16, color: C.soft, textAlign: "right" },
  back: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, minHeight: 36, maxWidth: "100%", paddingLeft: 18, paddingRight: 20 },
  backText: { flexShrink: 1, color: C.deep },
  title: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, paddingBottom: 10 },
  words: { flex: 1, gap: 3 },
  big: { fontSize: TYPE.titlePhone, lineHeight: 27 },
});
