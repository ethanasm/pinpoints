// What the paying screens share.
import type { ReactNode } from "react";
import { useEffect } from "react";
import { AccessibilityInfo, ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, GROW, T } from "../theme.ts";
import type { Doing } from "./pay.ts";
import { usePay } from "./store.ts";
import { PAY } from "./switch.ts";

export const Out = ({ to, children }: { to: string; children: string }) => <Text accessibilityRole="link" style={s.link} onPress={() => void Linking.openURL(to)}>{children}</Text>;
export const Title = ({ children }: { children: string }) => <Text accessibilityRole="header" maxFontSizeMultiplier={GROW} style={[T.head, s.title]}>{children}</Text>;
export const Head = ({ children }: { children: string }) => <Text accessibilityRole="header" style={[T.head, s.head]}>{children}</Text>;
// Not the support page: it links to the site's start, which sells, and an app may not lead there.
export const Legal = () => <Text style={T.sub}><Out to={`${PAY!.site}/terms`}>Terms</Out>{"  ·  "}<Out to={`${PAY!.site}/privacy`}>Privacy policy</Out>{"  ·  "}<Out to="mailto:pinpoints@ethanasm.me">pinpoints@ethanasm.me</Out></Text>;

const WORKING: Record<Doing, string> = { buying: "Waiting for the App Store…", checking: "Checking your payment…", restoring: "Looking for your subscription…", "signing in": "Signing in…", "signing out": "Signing out…", deleting: "Deleting your account…" };

/** A page that says what is going on, and takes no taps meanwhile. */
export function Page({ children, top }: { children: ReactNode; top?: ReactNode }) {
  const { doing, said } = usePay();
  const insets = useSafeAreaInsets();
  useEffect(() => { if (said) AccessibilityInfo.announceForAccessibility(said); }, [said]);
  return (
    <View style={s.page}>
      {/* Always in sight, however far down the button was. */}
      {!!said && <View style={[s.said, { marginTop: insets.top + 8 }]}><Text style={T.text}>{said}</Text></View>}
      <ScrollView contentContainerStyle={[s.inside, { paddingTop: said ? 12 : insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
        {top}
        {children}
      </ScrollView>
      {doing && <View style={s.over} accessibilityViewIsModal><View style={[s.busy, T.shadow]}><ActivityIndicator color={C.deep} /><Text style={T.bold}>{WORKING[doing]}</Text></View></View>}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.panel },
  inside: { paddingHorizontal: 20, gap: 14 },
  title: { fontSize: 31, lineHeight: 36, marginTop: 8 },
  head: { fontSize: 20, marginTop: 12 },
  link: { color: C.deep, textDecorationLine: "underline" },
  said: { marginHorizontal: 20, padding: 14, borderRadius: 14, backgroundColor: C.tint },
  over: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", backgroundColor: C.busy },
  busy: { flexDirection: "row", alignItems: "center", gap: 12, padding: 20, borderRadius: 18, backgroundColor: C.panel },
});
