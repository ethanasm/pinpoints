// The open hotel, in the sheet.
import { Linking, StyleSheet, Text, View } from "react-native";
import type { Hotel } from "../../web/src/data.ts";
import { addressLine, brandAndChain, confirmed, website } from "../../web/src/text.ts";
import { FACTS, T } from "./theme.ts";
import { Button, Swatch } from "./ui.tsx";

const open = (url: string) => void Linking.openURL(url).catch(console.warn);
/** Apple Maps, by position, so that it can't pick another hotel of the same name. */
const directions = (h: Hotel) => `https://maps.apple.com/directions?destination=${h.lat},${h.lon}`;

export function HotelCard({ hotel, away, first = false }: { hotel: Hotel; /** Whether its address comes before what can be done. */ first?: boolean; /** How far it is, where that is known. */ away?: string | undefined }) {
  // The pin of an approximate one is only near the hotel, so its address is the better guide.
  const to = hotel.approx ? `https://maps.apple.com/directions?destination=${encodeURIComponent(addressLine(hotel))}` : directions(hotel);
  const address = <Text style={T.sub} selectable>{[hotel.street, hotel.area].filter(Boolean).join(", ")}</Text>;
  return (
    <View style={s.card}>
      <View style={s.who}><Swatch chain={hotel.chain} /><Text style={T.sub}>{brandAndChain(hotel)}</Text></View>
      {!!away && <Text style={T.bold}>{away}</Text>}
      {first && address}
      <View style={s.links}>
        {!!website(hotel) && <Button link style={s.link} onPress={() => open(website(hotel))}>Hotel website</Button>}
        <Button link quiet style={s.link} onPress={() => open(to)}>Directions</Button>
      </View>
      <View style={[s.facts, FACTS]}>
        {!first && address}
        <Text style={T.sub}>{confirmed(hotel)}{hotel.approx && " The pin is near the hotel, not on it."}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { paddingHorizontal: 20, gap: 12 },
  who: { flexDirection: "row", alignItems: "center", gap: 7 },
  links: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  link: { flexGrow: 1 },
  facts: { gap: 12 },
});
