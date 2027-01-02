// The quiet way from a flight to Vacation Price Tracker, for someone who wants to follow its price there. Off unless the app is
// built with PINPOINTS_TRACK=1 (mobile/app.config.ts). The site has the same (web/src/track/button.tsx).
import Constants from "expo-constants";
import { useState } from "react";
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { RADIUS, TOUCH } from "../../shared/look.ts";
import { weekly } from "../../web/src/flights/words.ts";
import { flightsOf, question, trackLink, type Asked, type Flight } from "../../web/src/track/link.ts";
import { Icon } from "./icons.tsx";
import { MenuPage } from "./menu.tsx";
import { C, T } from "./theme.ts";

const ON = Constants.expoConfig?.extra?.["track"] === true;
const WORDS = "Track prices in Vacation Price Tracker";

/**
 * `travelers` has each one's ways there. One flight opens at once, and with several someone says which, because they take only one.
 * It gives them no way back: the app doesn't open our web addresses, so that would lead to the website, which sells Pinpoints.
 */
export function Track({ travelers, ...asked }: { travelers: Parameters<typeof flightsOf>[0] } & Omit<Asked, "back">) {
  const [open, setOpen] = useState(false);
  const flights = ON ? flightsOf(travelers) : [];
  const [first] = flights;
  if (!first) return null;
  const one = flights.length === 1;
  // It opens their app where the phone has it. `pinpoints_ios` tells them never to sell on their website to someone from here.
  const track = (flight: Flight) => { setOpen(false); void Linking.openURL(trackLink("pinpoints_ios", flight, asked)).catch(console.warn); };
  return (
    <>
      <Pressable accessibilityRole={one ? "link" : "button"} accessibilityLabel={WORDS} onPress={() => (one ? track(first) : setOpen(true))} style={({ pressed }) => [s.quiet, pressed && { opacity: 0.6 }]}>
        <Image source={require("../../web/src/track/vpt.png") as number} accessible={false} style={s.mark} />
        <Text style={[T.bold, s.words]}>{WORDS}</Text><Icon name="chevron.right" size={13} color={C.soft} />
      </Pressable>
      <MenuPage open={open} title={question(flights)} onClose={() => setOpen(false)}>
        <ScrollView>
          {flights.map((flight) => {
            const { from, to, n } = flight;
            const about = `${from.label} to ${to.label}${n > 0 ? ` · ${weekly(n)}` : ""}`;
            return (
              <Pressable key={`${from.code} ${to.code}`} accessibilityRole="link" accessibilityLabel={`${from.code} to ${to.code}, ${about}`} onPress={() => track(flight)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.hover }]}>
                <View style={s.words}><Text style={T.bold}>{`${from.code} → ${to.code}`}</Text><Text style={T.sub}>{about}</Text></View><Icon name="chevron.right" size={13} color={C.soft} />
              </Pressable>
            );
          })}
        </ScrollView>
      </MenuPage>
    </>
  );
}

const s = StyleSheet.create({
  quiet: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, marginHorizontal: 20, marginTop: 12, paddingHorizontal: 16, paddingVertical: 10, borderRadius: RADIUS.button, backgroundColor: C.tint },
  mark: { width: 20, height: 20, borderRadius: 5 },
  words: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: TOUCH + 14, paddingHorizontal: 20, paddingVertical: 10 },
});
