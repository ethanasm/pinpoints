// The two filters, each a page of ticks over the map.
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ChainId } from "../../shared/chains.ts";
import type { Hotel } from "../../web/src/data.ts";
import { brandChoices, chainChoices, chainName, toggleBrand, toggleChain, type Choice, type Filters } from "../../web/src/filter.ts";
import { hotels as count } from "../../web/src/text.ts";
import { Icon } from "./icons.tsx";
import { MenuPage } from "./menu.tsx";
import { yours } from "./mine.ts";
import { mine } from "./store.ts";
import { C, T } from "./theme.ts";
import { Swatch } from "./ui.tsx";

export type Menu = "" | "chain" | "brand";

export const Tick = ({ choice, chain, said = count(choice.count), onPress }: { choice: Choice; chain?: ChainId; /** What a screen reader says of its number. */ said?: string; onPress: () => void }) => (
  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: choice.on }} accessibilityLabel={[choice.name, said].filter(Boolean).join(", ")} onPress={onPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.hover }]}>
    <View style={[s.box, choice.on && s.boxOn]}>{choice.on && <Icon name="checkmark" size={13} color={C.on} />}</View>
    {chain && <Swatch chain={chain} />}
    <Text style={[T.text, s.name]}>{choice.name}</Text>
    {!!said && <Text style={T.sub}>{choice.count.toLocaleString("en-US")}</Text>}
  </Pressable>
);

export function FilterMenu({ menu, all, filters, shown, unit, onChange, onClose }: { menu: Menu; all: Hotel[]; filters: Filters; shown: number; onChange: (to: Filters) => void; /** What the numbers count, where it isn't the hotels on the map. */ unit?: string | undefined; onClose: () => void }) {
  const brand = menu === "brand";
  // One tap takes the ticks away, and the next brings your programs back.
  const other = brand
    ? filters.brands.size ? { text: "Clear", onPress: () => onChange({ chains: filters.chains, brands: new Set() }) } : undefined
    : filters.chains.size ? { text: "Clear", onPress: () => onChange({ chains: new Set(), brands: new Set() }) }
    : mine()?.length ? { text: "Your programs", onPress: () => onChange(yours(mine())) } : undefined;
  return (
    <MenuPage open={!!menu} title={brand ? "Brands" : "Programs"} done={`Show ${count(shown)}`} other={other} onClose={onClose}>
      <ScrollView>
        {!!unit && <Text style={[T.sub, s.unit]}>{unit}</Text>}
        {menu === "chain" && chainChoices(all, filters).map((c) => <Tick key={c.key} choice={c} chain={c.key as ChainId} onPress={() => onChange(toggleChain(filters, c.key as ChainId))} />)}
        {brand && brandChoices(all, filters).map(({ chain, choices }) => (
          <View key={chain}>
            <Text accessibilityRole="header" style={[T.part, s.chain]}>{chainName(chain)}</Text>
            {choices.map((c) => <Tick key={c.key} choice={c} onPress={() => onChange(toggleBrand(filters, c.key))} />)}
          </View>
        ))}
      </ScrollView>
    </MenuPage>
  );
}

const s = StyleSheet.create({
  chain: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 20, paddingVertical: 8 },
  unit: { paddingHorizontal: 20, paddingBottom: 6 },
  name: { flex: 1 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: C.edge, alignItems: "center", justifyContent: "center" },
  boxOn: { borderColor: C.deep, backgroundColor: C.deep },
});
