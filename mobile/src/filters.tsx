// The two filters, each a page of ticks over the map.
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import type { ChainId } from "../../shared/chains.ts";
import type { Hotel } from "../../web/src/data.ts";
import { brandChoices, chainChoices, chainName, toggleBrand, toggleChain, type Choice, type Filters } from "../../web/src/filter.ts";
import { hotels as count } from "../../web/src/text.ts";
import { Icon } from "./icons.tsx";
import { setFilters } from "./store.ts";
import { C, T } from "./theme.ts";
import { Button, Swatch } from "./ui.tsx";

export type Menu = "" | "chain" | "brand";

const Tick = ({ choice, chain, onPress }: { choice: Choice; chain?: ChainId; onPress: () => void }) => (
  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: choice.on }} accessibilityLabel={`${choice.name}, ${count(choice.count)}`} onPress={onPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.ground }]}>
    <View style={[s.box, choice.on && s.boxOn]}>{choice.on && <Icon name="checkmark" size={13} color={C.white} />}</View>
    {chain && <Swatch chain={chain} />}
    <Text style={[T.text, s.name]}>{choice.name}</Text>
    <Text style={T.sub}>{choice.count.toLocaleString("en-US")}</Text>
  </Pressable>
);

export function FilterMenu({ menu, all, filters, shown, onClose }: { menu: Menu; all: Hotel[]; filters: Filters; shown: number; onClose: () => void }) {
  return (
    <Modal visible={!!menu} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView edges={["bottom"]} style={s.page}>
          <View style={s.head}><Text accessibilityRole="header" style={[T.head, s.title]}>{menu === "brand" ? "Brands" : "Programs"}</Text>
            {!!(menu === "brand" ? filters.brands.size : filters.chains.size) && <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setFilters(menu === "brand" ? { chains: filters.chains, brands: new Set() } : { chains: new Set(), brands: new Set() })}><Text style={[T.bold, { color: C.teal }]}>Clear</Text></Pressable>}</View>
          <ScrollView>
            {menu === "chain" && chainChoices(all, filters).map((c) => <Tick key={c.key} choice={c} chain={c.key as ChainId} onPress={() => setFilters(toggleChain(filters, c.key as ChainId))} />)}
            {menu === "brand" && brandChoices(all, filters).map(({ chain, choices }) => (
              <View key={chain}>
                <Text accessibilityRole="header" style={[T.head, s.chain]}>{chainName(chain)}</Text>
                {choices.map((c) => <Tick key={c.key} choice={c} onPress={() => setFilters(toggleBrand(filters, c.key))} />)}
              </View>
            ))}
          </ScrollView>
          <Button onPress={onClose} style={s.done}>{`Show ${count(shown)}`}</Button>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.white },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 24, paddingBottom: 10 },
  title: { fontSize: 25 },
  chain: { color: C.teal, fontSize: 17, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 20, paddingVertical: 8 },
  name: { flex: 1 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: C.edge, alignItems: "center", justifyContent: "center" },
  boxOn: { borderColor: C.teal, backgroundColor: C.teal },
  done: { marginHorizontal: 20, marginVertical: 10 },
});
