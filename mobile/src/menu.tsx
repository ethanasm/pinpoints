// A page of choices over the map: its frame, and one that picks a single thing.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import type { ChainId } from "../../shared/chains.ts";
import { fold } from "../../shared/text.ts";
import { Icon } from "./icons.tsx";
import { RADIUS, TYPE } from "../../shared/look.ts";
import { C, T } from "./theme.ts";
import { Button, Swatch } from "./ui.tsx";

export const MenuPage = ({ open, title, done, other, onClose, children }: { open: boolean; title: string; done?: string; /** What else a tap at the top does. */ other?: { text: string; onPress: () => void } | undefined; onClose: () => void; children: ReactNode }) => (
  <Modal visible={open} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={onClose}>
    <SafeAreaProvider>
      <SafeAreaView edges={["bottom"]} style={s.page}>
        <View style={s.head}><Text accessibilityRole="header" style={[T.head, s.title]}>{title}</Text>
          {(other || !done) && <Pressable accessibilityRole="button" hitSlop={12} onPress={other?.onPress ?? onClose}><Text style={[T.bold, { color: C.deep }]}>{other?.text ?? "Close"}</Text></Pressable>}</View>
        {children}
        {!!done && <Button onPress={onClose} style={s.done}>{done}</Button>}
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>
);

export interface Choice {
  key: string;
  name: string;
  /** Left out where there is none to give. */
  count?: number;
  off?: boolean;
  chain?: ChainId;
}

export interface Picking {
  title: string;
  /** The choice that takes the pick away. */
  any: string;
  /** What the numbers are. */
  unit: string;
  now: string;
  choices: Choice[];
  onPick: (key: string) => void;
}

/** Shows `menu`, or nothing without one. */
export function PickMenu({ menu: open, onClose }: { menu: Picking | undefined; onClose: () => void }) {
  // The last one stays while the page slides away.
  const last = useRef(open);
  if (open) last.current = open;
  const menu = last.current;
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const asked = fold(query);
    return !menu ? [] : [...(asked ? [] : [{ key: "", name: menu.any }]), ...menu.choices.filter((c) => ` ${fold(c.name)}`.includes(` ${asked}`))];
  }, [menu, query]);
  const close = () => { setQuery(""); onClose(); };
  return (
    <MenuPage open={!!open} title={menu?.title ?? ""} onClose={close}>
      {(menu?.choices.length ?? 0) > 9 && <TextInput value={query} onChangeText={setQuery} placeholder="Search this list" placeholderTextColor={C.soft} accessibilityLabel="Search this list" autoCorrect={false} clearButtonMode="while-editing" style={[T.text, s.find]} />}
      <Text style={[T.sub, s.unit]}>{menu?.unit}</Text>
      <FlatList<Choice> data={shown} keyExtractor={(c) => c.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
        renderItem={({ item: c }) => {
          const on = menu!.now === c.key;
          const off = !!c.off && !on;
          return (
            <Pressable accessibilityRole="radio" accessibilityState={{ checked: on, disabled: off }} accessibilityLabel={c.count === undefined ? c.name : `${c.name}, ${c.count.toLocaleString("en-US")}`} disabled={off} onPress={() => { menu!.onPick(c.key); close(); }} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.hover }, off && { opacity: 0.45 }]}>
              <View style={s.tick}>{on && <Icon name="checkmark" size={16} />}</View>
              {c.chain && <Swatch chain={c.chain} />}
              <Text style={[c.key ? T.text : T.bold, s.name]}>{c.name}</Text>
              {c.count !== undefined && <Text style={T.sub}>{c.count.toLocaleString("en-US")}</Text>}
            </Pressable>
          );
        }} />
    </MenuPage>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.panel },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 24, paddingBottom: 10 },
  title: { fontSize: TYPE.title, flexShrink: 1 },
  done: { marginHorizontal: 20, marginVertical: 10 },
  find: { minHeight: 48, marginHorizontal: 20, paddingHorizontal: 16, borderRadius: RADIUS.field, backgroundColor: C.tint, lineHeight: undefined },
  unit: { paddingHorizontal: 20, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 20, paddingVertical: 8 },
  tick: { width: 18 },
  name: { flex: 1 },
});
