// The parts of a list that only the Trains tab has.
import { useMemo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { planesIn, planeWords } from "../../../web/src/trains/beside.ts";
import type { Change, Spot, Trip } from "../../../web/src/trains/net.ts";
import { changeWords, stopsOf, TIMES, tripWords } from "../../../web/src/trains/page.ts";
import type { View as Shown } from "../../../web/src/trains/view.ts";
import { WEEKDAYS, type Remark } from "../../../web/src/trains/words.ts";
import { flightSource } from "../flights/store.ts";
import { Icon } from "../icons.tsx";
import { Note } from "../side/rows.tsx";
import { BRAND, RADIUS } from "../../../shared/look.ts";
import { C, T } from "../theme.ts";

export const Remarks = ({ all }: { all: Remark[] }) => <>{all.map((r) => <Note key={r.title} title={r.title} text={r.text} />)}</>;
export const Tip = ({ children }: { children: string }) => <Text style={[T.sub, s.tip]}>{children}</Text>;

/** What the colours on the map mean. */
export const Legend = () => (
  <View style={s.legend} accessibilityElementsHidden>{TIMES.map((t) => <View key={t.name} style={s.key}><View style={[s.dot, { backgroundColor: t.color }]} /><Text style={T.sub}>{t.short}</Text></View>)}</View>
);

/** The train beside the plane. The plane's half shows once the flights are read, if there are any. */
export function Compare({ from, to, right, under, onPlane }: { from: Spot; to: Spot; right: string; under: string; onPlane: (at: string) => void }) {
  const now = flightSource.use();
  const planes = useMemo(() => (typeof now === "string" ? null : planesIn(now.net, from.town, to.town)), [now, from, to]);
  const plane = planes && planeWords(planes);
  return (
    <View style={s.ways}>
      <View style={[s.way, s.on]} accessible><View style={s.kind}><Icon name="tram.fill" size={16} /><Text style={T.sub}>Train</Text></View><Text style={T.bold}>{right}</Text><Text style={T.sub}>{under}</Text></View>
      {plane && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Plane, ${plane.right}, ${plane.under}`} onPress={() => onPlane(planes.url)} style={({ pressed }) => [s.way, pressed && { opacity: 0.6 }]}>
          <View style={s.kind}><Icon name="airplane" size={16} /><Text style={T.sub}>Plane</Text></View><Text style={T.bold}>{plane.right}</Text><Text style={T.sub}>{plane.under}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** `runs` is how many trains there are each day, where a day without any can't be picked. */
export const DayPicker = ({ now, runs, onPick }: { now: number; runs?: number[]; onPick: (day: number) => void }) => (
  <View style={s.days} accessibilityRole="tablist">
    {WEEKDAYS.map((name, i) => {
      const off = !!runs && !runs[i];
      return <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: i === now, disabled: off }} disabled={off} onPress={() => onPick(i)} style={[s.day, i === now && s.picked]}><Text maxFontSizeMultiplier={1.4} style={[T.bold, s.dayText, i === now && { color: C.on }, off && { color: C.edge }]}>{name.slice(0, 3)}</Text></Pressable>;
    })}
  </View>
);

/** A column of times, which grows with the text so that none breaks in two. */
function Time({ children }: { children: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  return <Text style={[T.sub, s.time, { width: 76 * Math.max(1, fontScale) }]}>{children}</Text>;
}

/** Every stop of one train, with the time at each. */
export const Stops = ({ trip, chain, onStop }: { trip: Trip; chain: Shown["chain"]; onStop: (town: string) => void }) => (
  <View style={s.stops}>
    {stopsOf(trip, chain).map((stop, i, all) => (
      <Pressable key={stop.key} testID="stop" accessibilityRole="button" accessibilityLabel={[stop.time, stop.label, stop.sub].filter(Boolean).join(", ")} onPress={() => onStop(stop.town)} style={({ pressed }) => [s.stop, pressed && { opacity: 0.6 }]}>
        <Time>{stop.time}</Time>
        <View style={s.track}><View style={[s.line, !i && { top: 20 }, i === all.length - 1 && { bottom: undefined, height: 20 }]} /><View style={[s.mark, stop.end && { backgroundColor: BRAND.coral }]} /></View>
        <View style={s.words}><Text style={stop.end ? T.bold : T.text}>{stop.label}</Text>{!!stop.sub && <Text style={T.sub}>{stop.sub}</Text>}</View>
      </Pressable>
    ))}
  </View>
);

/** One train of a day. A tap opens its stops. */
export function TripRow({ trip, open, many, chain, onOpen, onStop }: { trip: Trip; open: boolean; many: boolean; chain: Shown["chain"]; onOpen: () => void; onStop: (town: string) => void }) {
  const { times, later, sub, right, under } = tripWords(trip, many);
  return (
    <View style={open && s.opened}>
      <Pressable testID="trip" accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={[times, later, sub, right, under].filter(Boolean).join(", ")} onPress={onOpen} style={({ pressed }) => [s.trip, pressed && { backgroundColor: C.hover }]}>
        <View style={s.words}><Text style={T.bold}>{times}{!!later && <Text style={T.sub}>  {later}</Text>}</Text><Text style={T.sub}>{sub}</Text></View>
        <View style={s.right}><Text style={T.bold}>{right}</Text><Text style={T.sub}>{under}</Text></View>
        <Icon name={open ? "chevron.up" : "chevron.down"} size={12} color={C.soft} />
      </Pressable>
      {open && <Stops trip={trip} chain={chain} onStop={onStop} />}
    </View>
  );
}

/** A way there with one change. */
export function Itinerary({ way }: { way: Change }) {
  const { times, later, total, steps } = changeWords(way);
  return (
    <View style={s.change} accessible>
      <View style={s.top}><Text style={[T.bold, s.words]}>{times}{!!later && <Text style={T.sub}>  {later}</Text>}</Text><Text style={T.bold}>{total}</Text></View>
      {steps.map(([time, text]) => <View key={text} style={s.step}><Time>{time}</Time><Text style={[T.sub, s.words]}>{text}</Text></View>)}
    </View>
  );
}

export const Facts = ({ all }: { all: [what: string, value: string][] }) => (
  <View style={s.facts}>{all.map(([what, value]) => <View key={what} style={s.top} accessible><Text style={T.sub}>{what}</Text><Text style={[T.bold, s.value]}>{value}</Text></View>)}</View>
);

const s = StyleSheet.create({
  tip: { paddingHorizontal: 20, paddingVertical: 4 },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, paddingHorizontal: 20, paddingVertical: 6 },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: C.edge },
  ways: { flexDirection: "row", gap: 10, paddingHorizontal: 20, paddingVertical: 8 },
  way: { flex: 1, gap: 2, padding: 14, borderRadius: 18, borderWidth: 1.5, borderColor: C.line },
  on: { borderColor: C.deep, backgroundColor: C.tint },
  kind: { flexDirection: "row", alignItems: "center", gap: 7 },
  days: { flexDirection: "row", gap: 4, paddingHorizontal: 16, paddingVertical: 8 },
  day: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: RADIUS.chip, backgroundColor: C.tint },
  picked: { backgroundColor: C.deep },
  dayText: { fontSize: 14 },
  stops: { paddingHorizontal: 20, paddingBottom: 8 },
  stop: { flexDirection: "row", minHeight: 44 },
  time: { paddingTop: 10 },
  track: { width: 24, alignItems: "center" },
  line: { position: "absolute", top: 0, bottom: 0, width: 3, backgroundColor: BRAND.coral },
  mark: { marginTop: 13, width: 14, height: 14, borderRadius: 7, borderWidth: 3, borderColor: BRAND.coral, backgroundColor: C.panel },
  words: { flex: 1, gap: 1, justifyContent: "center" },
  opened: { backgroundColor: C.panel },
  trip: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 20, paddingVertical: 9 },
  right: { alignItems: "flex-end", gap: 1 },
  change: { gap: 4, marginHorizontal: 20, marginVertical: 6, padding: 14, borderRadius: 18, borderWidth: 1.5, borderColor: C.line },
  top: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  step: { flexDirection: "row" },
  facts: { gap: 6, paddingHorizontal: 20, paddingVertical: 8 },
  value: { flexShrink: 1, textAlign: "right" },
});
