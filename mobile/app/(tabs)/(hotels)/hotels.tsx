// The start screen of the Hotels tab.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FEATURED } from "../../../../shared/featured.ts";
import { Data } from "../../../../web/src/data.ts";
import { chainName } from "../../../../web/src/filter.ts";
import { hotels } from "../../../../web/src/text.ts";
import { GLOBES } from "../../../src/globes.ts";
import { named, yours } from "../../../src/mine.ts";
import { NightChips, NightPage, NightRow } from "../../../src/night.tsx";
import { hotelSource, NEAR, setFilters, useMine, useStore } from "../../../src/store.ts";
import { N } from "../../../src/theme.ts";
import { Button, Say, Swatch } from "../../../src/ui.tsx";

export default function Start() {
  const router = useRouter();
  const { data } = useStore();
  const own = useMine();
  // What was ticked in the last place doesn't carry over to one opened from here.
  const go = (to: "/find" | { pathname: "/place/[id]"; params: { id: string } }) => { setFilters(yours(own)); router.push(to); };
  useFocusEffect(useCallback(hotelSource.takeNewer, []));
  const places = data instanceof Data ? FEATURED.flatMap(({ id }) => data.place(id) ?? []) : [];
  return (
    <NightPage globe={GLOBES.hotels} title="Where are you headed?" text="Hotels from major loyalty programs, on one map." hint="Region, island or city" onFind={() => go("/find")} onAbout={() => router.push("/about")}
      say={data === "failed" ? <Say title="We couldn't read the list of hotels."><Button quiet onPress={() => void hotelSource.load()}>Try again</Button></Say> : undefined}
      foot="Not affiliated with, or endorsed by, any hotel company, airline or railway.">
      <NightRow icon="location.fill" name="Hotels near me" label="Hotels near me" onPress={() => go({ pathname: "/place/[id]", params: { id: NEAR } })} />
      <NightRow icon="checkmark.circle" kind={own?.length ? "Your programs" : "Showing"} label={`${own?.length ? `Your programs: ${named(own)}` : "Showing every program"}. Change`} right="Change" onPress={() => router.push("/programs")}
        name={own?.length ? <View style={s.chains}>{own.map((id) => <View key={id} style={s.chain}><Swatch chain={id} night /><Text style={N.bold}>{chainName(id)}</Text></View>)}</View> : "Every program"} />
      <NightChips all={places.map((place) => ({ key: place.id, name: place.name, right: hotels(place.count), onPress: () => go({ pathname: "/place/[id]", params: { id: place.id } }) }))} />
    </NightPage>
  );
}

const s = StyleSheet.create({
  chains: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 },
  chain: { flexDirection: "row", alignItems: "center", gap: 6 },
});
