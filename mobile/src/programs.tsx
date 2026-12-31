// Which programs someone uses: asked when the app is first opened, and changed from the start screen.
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CHAINS, type ChainId } from "../../shared/chains.ts";
import { Icon } from "./icons.tsx";
import { inOrder, named } from "./mine.ts";
import { mine, setMine } from "./store.ts";
import { C, GROW, T } from "./theme.ts";
import { Button, Round, Swatch } from "./ui.tsx";

export function Programs({ first, onDone }: { first?: boolean; onDone?: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const [ticked, setTicked] = useState<ReadonlySet<ChainId>>(() => new Set(mine() ?? []));
  const toggle = (id: ChainId) => {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    setTicked(next);
  };
  const done = (chains: ChainId[]) => { setMine(chains); onDone?.(); };
  const some = inOrder(ticked);
  return (
    <View style={s.page}>
      <ScrollView contentContainerStyle={[s.inside, { paddingTop: top + (first ? 28 : 12) }]}>
        {!first && <View style={s.bar}><Round icon="xmark" label="Close" onPress={() => onDone?.()} /></View>}
        <Text accessibilityRole="header" maxFontSizeMultiplier={GROW} style={[T.head, s.title]}>Which programs do you use?</Text>
        <Text style={[T.text, s.sub]}>The Hotels tab starts with only these. One tap shows the rest.{first && " You can change this later."}</Text>
        {CHAINS.map(({ id, name }) => {
          const on = ticked.has(id);
          return (
            <Pressable key={id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={name} onPress={() => toggle(id)} style={({ pressed }) => [s.program, on && s.on, pressed && { opacity: 0.6 }]}>
              <Swatch chain={id} /><Text style={[T.bold, s.name]}>{name}</Text><Icon name={on ? "checkmark.circle.fill" : "circle"} size={24} color={on ? C.deep : C.edge} />
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={[s.foot, { paddingBottom: bottom + 10 }]}>
        {!!some.length && <Button onPress={() => done(some)}>{some.length > 2 ? `Show these ${some.length} programs` : `Show ${named(some)}`}</Button>}
        <Button quiet={!!some.length} onPress={() => done([])}>Show every program</Button>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.panel },
  inside: { paddingHorizontal: 20, paddingBottom: 20, gap: 9 },
  bar: { flexDirection: "row", justifyContent: "flex-end" },
  title: { fontSize: 31, lineHeight: 36 },
  sub: { color: C.soft, marginBottom: 8 },
  program: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 58, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18, borderWidth: 1.5, borderColor: C.edge },
  on: { borderColor: C.deep, backgroundColor: C.tint },
  name: { flex: 1 },
  foot: { paddingHorizontal: 20, paddingTop: 10, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
});
