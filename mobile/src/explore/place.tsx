// A place in Explore, opened: when each can be there, the weather, and by airport who flies there and the hotels.
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { RADIUS } from "../../../shared/look.ts";
import type { ChainId } from "../../../shared/chains.ts";
import { anyOf, ofChain, type AirportWords, type CardWords } from "../../../web/src/explore/page.ts";
import type { View as Asked } from "../../../web/src/explore/view.ts";
import { HOTEL } from "../../../web/src/flights/page.ts";
import { hotels as count } from "../../../web/src/text.ts";
import { Note } from "../side/rows.tsx";
import { BIG, C, FACTS, T } from "../theme.ts";
import { Button, Swatch } from "../ui.tsx";

const spoken = (often: string) => often.replace(/^≈(.*)\/wk$/, "about $1 a week");

const Carriers = ({ ways }: Pick<AirportWords, "ways">) => ways.map((way) => (
  <View key={way.key} style={s.ways}>
    {!!way.from && <Text style={T.sub}>{way.from}</Text>}
    {way.legs.map(({ leg, name, time, often }) => <View key={leg.airline.code} accessible style={s.leg}><Text style={[T.bold, s.grow]}>{name}</Text><Text style={T.sub}>{[time, spoken(often)].filter(Boolean).join(", ")}</Text></View>)}
  </View>
));

/** For two people: where they can land, and the fastest way there for each. In large text a time has a line of its own, as three columns would break its words. */
function Meet({ meet: { heads, rows, fine } }: { meet: NonNullable<CardWords["meet"]> }) {
  const big = useWindowDimensions().fontScale > BIG;
  const look = (time: string) => (/\d/.test(time) ? T.bold : T.sub);
  return (
    <View style={[s.box, FACTS]}>
      {!big && <View style={s.leg} accessibilityElementsHidden><Text style={[T.sub, s.grow]}>Arrive at</Text>{heads.map((head) => <Text key={head} style={[T.sub, s.cell]}>{head}</Text>)}</View>}
      {rows.map(({ code, times }) => (
        <View key={code} accessible accessibilityLabel={[code, ...heads.map((head, i) => `${head}, ${times[i]}`)].join(". ")} style={!big && s.leg}>
          <Text style={[T.bold, !big && s.grow]}>{code}</Text>
          {times.map((time, i) => (big ? <Text key={heads[i]} style={T.sub}>{`${heads[i]}: `}<Text style={look(time)}>{time}</Text></Text> : <Text key={heads[i]} style={[look(time), s.cell]}>{time}</Text>))}
        </View>
      ))}
      <Text style={T.sub}>{fine}</Text>
    </View>
  );
}

function Split({ ways, text }: NonNullable<CardWords["split"]>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <View style={s.pad}><Button quiet onPress={() => setOpen(!open)}>{open ? "Hide separate arrivals" : "Compare separate arrivals"}</Button></View>
      {open && <Note title="Different airports." text={`${ways.map(({ legs, apart }) => `${legs.join(", ")}: ${apart}.`).join(" ")} ${text}`} />}
    </>
  );
}

function Airport({ airport: { code, name, ways, chains }, view, folded, onHotels }: { airport: AirportWords; view: Asked; /** For two people the times come first, and who flies there when it is asked for. */ folded: boolean; onHotels: (chain: ChainId | "") => void }) {
  const [open, setOpen] = useState(!folded);
  return (
    <View style={[s.box, FACTS]}>
      <Text accessibilityRole="header" style={T.bold}>{`${name} · ${code}`}</Text>
      {open && <Carriers ways={ways} />}
      {folded && <Pressable accessibilityRole="button" accessibilityLabel={`${open ? "Hide" : "Show"} airlines to ${code}`} accessibilityState={{ expanded: open }} hitSlop={10} onPress={() => setOpen(!open)}><Text style={[T.bold, { color: C.deep }]}>{open ? "Hide airlines" : "Show airlines"}</Text></Pressable>}
      <Text style={T.sub}>{chains.length ? `Hotels within ${HOTEL} miles` : `No ${view.chains.length ? `${anyOf(view)} hotels` : "hotels"} within ${HOTEL} miles`}</Text>
      {chains.length > 0 && (
        <View style={s.chips}>
          {chains.map(({ id, name: chain, n }) => <Pressable key={id} accessibilityRole="button" accessibilityLabel={`${chain}, ${count(n)} within ${HOTEL} miles of ${code}`} onPress={() => onHotels(id)} style={({ pressed }) => [s.chip, pressed && { opacity: 0.6 }]}><Swatch chain={id} /><Text style={T.bold}>{ofChain(n, id)}</Text></Pressable>)}
        </View>
      )}
    </View>
  );
}

export const PlaceCard = ({ card, view, onHotels }: { card: CardWords; view: Asked; onHotels: (area: string, chain: ChainId | "") => void }) => (
  <View style={s.card}>
    {card.meet && <View style={s.pad}><Meet meet={card.meet} /></View>}
    {card.split && <Split {...card.split} />}
    {card.weather && (
      <View style={s.pad}><View style={[s.box, FACTS]}>
        <Text accessibilityRole="header" style={T.bold}>{card.weather.title}</Text>
        {[["Afternoon high", card.weather.high], ["Rain and snow in the month", card.weather.rain]].map(([what, much]) => <View key={what} accessible style={s.leg}><Text style={[T.sub, s.grow]}>{what}</Text><Text style={T.bold}>{much}</Text></View>)}
      </View></View>
    )}
    {!!card.apart && <Note title="Different airports." text={card.apart} />}
    {card.airports.map((airport) => <View key={airport.code} style={s.pad}><Airport airport={airport} view={view} folded={!!card.meet} onHotels={(chain) => onHotels(airport.area, chain)} /></View>)}
  </View>
);

const s = StyleSheet.create({
  card: { gap: 12 },
  pad: { paddingHorizontal: 20 },
  box: { gap: 10 },
  ways: { gap: 6 },
  leg: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 12 },
  grow: { flexGrow: 1, flexShrink: 1 },
  cell: { width: "32%", textAlign: "right" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 44, paddingHorizontal: 14, borderRadius: RADIUS.chip, backgroundColor: C.tint },
});
