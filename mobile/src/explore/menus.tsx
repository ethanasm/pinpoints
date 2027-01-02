// Explore's filters: hotel programs, the longest flight, a month with its weather, and an airline or alliance.
import { useRef } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { CHAINS } from "../../../shared/chains.ts";
import { RADIUS } from "../../../shared/look.ts";
import { dryWords, MONTHS, TIMES, took, warmWords, withProgram, type ExplorePage, type Know } from "../../../web/src/explore/page.ts";
import { ALLIANCES, type View as Asked } from "../../../web/src/explore/view.ts";
import { HOTEL } from "../../../web/src/flights/page.ts";
import { count } from "../../../web/src/flights/words.ts";
import { Tick } from "../filters.tsx";
import { MenuPage, PickMenu, type Picking } from "../menu.tsx";
import { Segments } from "../side/rows.tsx";
import { mine } from "../store.ts";
import { C, GROW, T } from "../theme.ts";
import { setUnit, useUnit } from "./store.ts";

export type Menu = "" | "chain" | "time" | "month" | "airline";
interface Props { menu: Menu; know: Know; page: ExplorePage; view: Asked; onChange: (patch: Partial<Asked>) => void; onClose: () => void }

function Programs({ know, view, onChange }: Props) {
  const toggle = (id: Asked["chains"][number]) => onChange({ chains: CHAINS.map((c) => c.id).filter((c) => (c === id ? !view.chains.includes(c) : view.chains.includes(c))) });
  return (
    <ScrollView>
      <Text style={[T.sub, s.about]}>{`Places with any of these within ${HOTEL} miles of the airport. The numbers are for each alone.`}</Text>
      {CHAINS.map(({ id, name }) => { const n = withProgram(know, view, id); return <Tick key={id} chain={id} choice={{ key: id, name, count: n, on: view.chains.includes(id) }} said={count(n, "destination")} onPress={() => toggle(id)} />; })}
    </ScrollView>
  );
}

function Weather({ know, view, onChange }: Props) {
  const unit = useUnit();
  return (
    <ScrollView>
      <Text style={[T.sub, s.about]}>Averages of {know.climate.years?.join("–")} from <Text accessibilityRole="link" style={s.link} onPress={() => void Linking.openURL("https://meteostat.net/")}>Meteostat</Text> (CC BY 4.0), not a forecast.</Text>
      <View style={s.months}>
        {MONTHS.map((name, i) => { const on = view.month === i + 1; return (
          <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on }} onPress={() => onChange({ month: i + 1 })} style={({ pressed }) => [s.month, on && { backgroundColor: C.deep }, pressed && { opacity: 0.6 }]}><Text maxFontSizeMultiplier={GROW} style={[T.bold, on && { color: C.on }]}>{name.slice(0, 3)}</Text></Pressable>
        ); })}
      </View>
      {(["warm", "dry"] as const).map((key) => <Tick key={key} choice={{ key, name: key === "warm" ? warmWords(unit) : dryWords(unit), count: 0, on: view[key] }} said="" onPress={() => onChange({ [key]: !view[key], month: view.month || new Date().getMonth() + 1 })} />)}
      <Segments now={unit} all={[["F", "°F, inches"], ["C", "°C, mm"]]} onPick={setUnit} />
    </ScrollView>
  );
}

const IN = "in ";
/** One list for both, since an airline is in one alliance at most. */
function airlines(know: Know, page: ExplorePage, view: Asked, onChange: Props["onChange"]): Picking {
  const all = new Map<string, { name: string; n: number }>();
  for (const spot of page.from) for (const { airline, places } of know.net.airlinesFrom(spot)) all.set(airline.code, { name: airline.name, n: Math.max(places, all.get(airline.code)?.n ?? 0) });
  return {
    title: "Airline or alliance", any: "Any airline", unit: page.from.length > 1 ? "Destinations from one of the two" : `Destinations from ${page.from[0]!.label}`, now: view.airline || (view.alliance && IN + view.alliance),
    onPick: (key) => onChange(key.startsWith(IN) ? { airline: "", alliance: ALLIANCES.find(([id]) => IN + id === key)![0] } : { airline: key, alliance: "" }),
    choices: [...(know.extra.alliances ? ALLIANCES.map(([id, name]) => ({ key: IN + id, name })) : []), ...[...all].sort((a, b) => b[1].n - a[1].n).map(([key, { name, n }]) => ({ key, name, count: n }))],
  };
}
const times = (page: ExplorePage, view: Asked, onChange: Props["onChange"]): Picking => ({
  title: "Longest flight", any: "Any flight time", unit: `Usual time in the air${page.from.length > 1 ? ", for each of you" : ""}`, now: view.most ? String(view.most) : "", onPick: (key) => onChange({ most: Number(key) }),
  choices: [...new Set([...TIMES, ...(view.most ? [view.most] : [])])].sort((a, b) => a - b).map((m) => ({ key: String(m), name: `${took(m)} or less` })),
});

export function ExploreMenus(props: Props) {
  const { menu, know, page, view, onChange, onClose } = props;
  const done = `See ${count(page.all.length, "destination")}`;
  const own = mine() ?? [];
  // The programs stay while their page slides away. They are counted only once it was opened.
  const opened = useRef(false);
  if (menu) opened.current = menu === "chain";
  const clear = (on: boolean, patch: Partial<Asked>) => (on ? { text: "Clear", onPress: () => onChange(patch) } : undefined);
  return (
    <>
      <MenuPage open={menu === "chain"} title="Hotel programs" done={done} onClose={onClose} other={clear(view.chains.length > 0, { chains: [] }) ?? (own.length ? { text: "Your programs", onPress: () => onChange({ chains: own }) } : undefined)}>{opened.current && <Programs {...props} />}</MenuPage>
      <MenuPage open={menu === "month"} title={view.month ? `Typical ${MONTHS[view.month - 1]} weather` : "Typical weather"} done={done} onClose={onClose} other={clear(!!view.month, { month: 0, warm: false, dry: false })}><Weather {...props} /></MenuPage>
      <PickMenu menu={menu === "time" ? times(page, view, onChange) : menu === "airline" ? airlines(know, page, view, onChange) : undefined} onClose={onClose} />
    </>
  );
}

const s = StyleSheet.create({
  about: { paddingHorizontal: 20, paddingBottom: 8 },
  link: { color: C.deep, textDecorationLine: "underline" },
  months: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  month: { flexBasis: "22%", flexGrow: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: RADIUS.chip, backgroundColor: C.tint },
});
