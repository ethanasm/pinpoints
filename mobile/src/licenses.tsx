// The license texts of the code and fonts in the app. tools/site/licenses.ts collects them.
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import all from "../assets/licenses.json";
import { Icon } from "./icons.tsx";
import { C, T } from "./theme.ts";
import { Round } from "./ui.tsx";

interface License { names: string[]; text: string }

/** The text shows under a name that was tapped. A long one is cut in pieces, because iOS draws nothing for text that is too tall. */
type Row = { key: string } & ({ license: License } | { text: string });
const PIECE = 60;
const pieces = (text: string) => {
  const lines = text.split("\n");
  return Array.from({ length: Math.ceil(lines.length / PIECE) }, (_, i) => lines.slice(i * PIECE, (i + 1) * PIECE).join("\n"));
};

export default function Licenses() {
  const router = useRouter();
  const [open, setOpen] = useState<License | null>(null);
  const { top, bottom } = useSafeAreaInsets();
  const rows = (all as License[]).flatMap((license, n): Row[] => {
    const key = String(n);
    return [{ key, license }, ...(license === open ? pieces(license.text).map((text, i) => ({ key: `${key} ${i}`, text })) : [])];
  });
  return (
    <FlatList
      style={{ backgroundColor: C.white }}
      contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 24, paddingHorizontal: 20 }}
      data={rows}
      keyExtractor={(row) => row.key}
      ListHeaderComponent={
        <View style={s.start}>
          <View style={s.bar}><Round icon="xmark" label="Close" onPress={() => router.back()} /></View>
          <Text accessibilityRole="header" style={[T.head, s.title]}>License texts</Text>
          <Text style={T.text}>Pinpoints is made with the code and fonts below. Tap one to read its license.</Text>
        </View>
      }
      renderItem={({ item }) => ("text" in item ? <Text style={[T.sub, s.text]}>{item.text}</Text> : (
        <Pressable accessibilityRole="button" accessibilityLabel={item.license.names.join(", ")} accessibilityState={{ expanded: item.license === open }} onPress={() => setOpen(item.license === open ? null : item.license)} style={s.row}>
          <Text style={[T.bold, { flex: 1 }]}>{item.license.names.join(", ")}</Text>
          <Icon name={item.license === open ? "chevron.up" : "chevron.down"} size={13} color={C.soft} />
        </Pressable>
      ))}
    />
  );
}

const s = StyleSheet.create({
  start: { gap: 10, paddingBottom: 10 },
  bar: { flexDirection: "row", justifyContent: "flex-end" },
  title: { fontSize: 29 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 10, borderTopWidth: 1, borderColor: C.ground },
  text: { paddingBottom: 14 },
});
