// A tab that isn't built yet. It goes when the last of them is.
import { Linking, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { C, T } from "./theme.ts";
import { Button } from "./ui.tsx";

export const Later = ({ title, text, site }: { title: string; text: string; site?: string }) => (
  <SafeAreaView style={s.page}>
    <Text accessibilityRole="header" style={[T.head, s.title]}>{title}</Text>
    <Text style={T.text}>{text}</Text>
    {site && <Button quiet link onPress={() => void Linking.openURL(site)}>See it on the website</Button>}
  </SafeAreaView>
);

const s = StyleSheet.create({ page: { flex: 1, padding: 20, gap: 14, backgroundColor: C.white }, title: { fontSize: 33, marginTop: 24 } });
