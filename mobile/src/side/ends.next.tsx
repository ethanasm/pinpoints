// The new look's: each airport where a route ends with its own hotels, in place of ends.tsx (mobile/metro.config.js).
// A city's airports can be far apart, so their counts are never added up.
import { Pressable, StyleSheet, Text, View } from "react-native";
import { RADIUS } from "../../../shared/look.ts";
import { anyOf } from "../../../web/src/explore/page.ts";
import { shortChain } from "../../../web/src/filter.ts";
import { HOTEL, hotelsByAirport } from "../../../web/src/flights/page.ts";
import { hotels as count } from "../../../web/src/text.ts";
import { C, FACTS, T } from "../theme.ts";
import { Button, Swatch } from "../ui.tsx";
import type { EndsProps } from "./ends.tsx";

export function Ends({ to, page, chains, onOpen }: EndsProps) {
  const airports = hotelsByAirport(to, page, chains);
  if (!airports.some((a) => a.all)) return null;
  const several = airports.length > 1;
  return (
    <View style={s.ends}>
      <View>
        <Text accessibilityRole="header" style={[T.head, s.title]}>{`Hotels near ${to.label}${several ? " airports" : ""}`}</Text>
        <Text style={T.sub}>{`Within ${HOTEL} miles of ${several ? "each airport. Some hotels can be near more than one." : "the airport."}`}</Text>
      </View>
      {airports.map((a) => (
        <View key={a.code} style={[s.airport, FACTS]}>
          <Text accessibilityRole="header" style={T.bold}>{`${a.name} · ${a.code}`}</Text>
          {chains.length > 0 && a.all > 0 && !a.match && <Text style={T.sub}>{`No ${anyOf({ chains })} hotels here`}</Text>}
          {!a.all && <Text style={T.sub}>{`No hotels within ${HOTEL} miles`}</Text>}
          {a.chains.length > 0 && (
            <View style={s.chips}>
              {a.chains.map(({ id, n }) => (
                <Pressable key={id} accessibilityRole="button" accessibilityLabel={`${shortChain(id)}, ${count(n)} within ${HOTEL} miles of ${a.code}`} onPress={() => onOpen(a.area, id)} style={({ pressed }) => [s.chip, pressed && { opacity: 0.6 }]}>
                  <Swatch chain={id} /><Text style={T.text}>{shortChain(id)}</Text><Text style={T.bold}>{n.toLocaleString("en-US")}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {a.all > 0 && <Button quiet label={`All ${count(a.all)} within ${HOTEL} miles of ${a.code}`} onPress={() => onOpen(a.area, "")}>{`All ${count(a.all)}`}</Button>}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  ends: { paddingHorizontal: 20, paddingTop: 22, gap: 12 },
  title: { fontSize: 19 },
  airport: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 44, paddingHorizontal: 14, borderRadius: RADIUS.chip, backgroundColor: C.tint },
});
