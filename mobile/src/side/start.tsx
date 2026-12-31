// The start screen of the Flights and Trains tabs.
import type { SFSymbol } from "expo-symbols";
import { Text } from "react-native";
import type { ReactNode } from "react";
import { NightChips, NightPage, NightRow, type Pick } from "../night.tsx";
import { N } from "../theme.ts";

interface Props {
  title: string;
  text: string;
  hint: string;
  onFind: () => void;
  onAbout: () => void;
  globe: number;
  /** Said in place of everything under the text. */
  say?: ReactNode;
  examples: { icon: SFSymbol; kind: string; title: string; onPress: () => void }[];
  /** Whether the data is still being read, so there is nothing to show yet. */
  loading: boolean;
  picks: Pick[];
  foot: string;
}

export const SideStart = ({ examples, loading, picks, ...page }: Props) => (
  <NightPage {...page}>
    {loading && <Text style={N.text} accessibilityLiveRegion="polite">Loading…</Text>}
    <NightChips all={picks} />
    {examples.map((e) => <NightRow key={e.title} icon={e.icon} kind={e.kind} name={e.title} label={`${e.kind}, ${e.title}`} onPress={e.onPress} />)}
  </NightPage>
);
