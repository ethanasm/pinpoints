// Credits. The sources' terms ask for most of these, so keep them in step with NOTICE.md and the site's about.tsx.
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Data } from "../../web/src/data.ts";
import { day } from "../../web/src/text.ts";
import { countryName } from "../../web/src/trains/net.ts";
import { PAY } from "./pay/switch.ts";
import { useStore } from "./store.ts";
import { C, T } from "./theme.ts";
import { trainCredits } from "./trains/store.ts";
import { Button, Round } from "./ui.tsx";

const Out = ({ to, children }: { to: string; children: string }) => <Text accessibilityRole="link" style={s.link} onPress={() => void Linking.openURL(to)}>{children}</Text>;
const Head = ({ children }: { children: string }) => <Text accessibilityRole="header" style={[T.head, s.head]}>{children}</Text>;

/** Text with its addresses made links, each named by its site. */
const Linked = ({ text }: { text: string }) => <Text style={T.text}>{text.split(/(https?:\/\/[^\s,)]+)/).map((part, i) => (i % 2 ? <Out key={part} to={part}>{part.replace(/^https?:\/\/(?:www\.)?|\/$/g, "")}</Out> : part))}</Text>;

export default function About() {
  const router = useRouter();
  const { data } = useStore();
  const [credits, setCredits] = useState<Awaited<ReturnType<typeof trainCredits>> | "failed">([]);
  useEffect(() => { trainCredits().then(setCredits, (error: unknown) => { console.warn(error); setCredits("failed"); }); }, []);
  const { top, bottom } = useSafeAreaInsets();
  return (
    <ScrollView style={{ backgroundColor: C.panel }} contentContainerStyle={{ paddingTop: top + 8, paddingBottom: bottom + 84, paddingHorizontal: 20, gap: 10 }}>
      <View style={s.bar}><Round icon="chevron.left" label="Back" onPress={() => router.back()} /></View>
      <Text accessibilityRole="header" style={[T.head, s.title]}>About Pinpoints</Text>
      {PAY && <Button quiet onPress={() => router.push("/account")}>Subscription and account</Button>}
      <Text style={T.text}>A map of the hotels that belong to ten chains, of where airlines fly and of where trains go. All of it is on your phone and refreshes about once a week. {data instanceof Data ? `The hotels are from ${day(data.built)}. ` : ""}The list can still miss a hotel, or show one that has closed or changed hands, so check with the hotel before you book.</Text>
      <Text style={T.text}>Pinpoints is not affiliated with, sponsored by or endorsed by any hotel company, airline or railway. Their names belong to their owners and are used only to say which hotels, flights and trains are shown.</Text>
      <Text style={T.text}>“Hotels near me” works out the distances on your phone, and Pinpoints never receives where you are. The map around you comes from OpenFreeMap, like the map of any place you open.</Text>
      <Head>Where the hotels come from</Head>
      <Text style={T.text}><Out to="https://www.alltheplaces.xyz/">All The Places</Out> (CC0)</Text>
      <Text style={T.text}><Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out>, places (CDLA Permissive 2.0). Includes Foursquare data: Copyright 2024 Foursquare Labs, Inc. All rights reserved. (Apache 2.0)</Text>
      <Text style={T.text}>Four Seasons, Rosewood, Auberge Collection and 1 Hotels were checked by hand.</Text>
      <Head>Where the places come from</Head>
      <Text style={T.text}><Out to="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</Out>, <Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out> (<Out to="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</Out>)</Text>
      <Text style={T.text}>geoBoundaries, Esri Community Maps contributors and Land Information New Zealand (CC BY 4.0)</Text>
      <Text style={T.text}>© Microsoft, Maps Entity Variant Names (ODbL)</Text>
      <Head>Where the flights come from</Head>
      <Text style={T.text}>From the signals planes send as they fly, collected by volunteers. A route is shown when an airline was tracked on it both ways, at least six times in four weeks and at least once, either way, in the last seven days. Flights one way only count when there are about five a week, and flights between two airports of one city never do, since they are nearly always planes being moved. Regional airlines count as the airline that sells the ticket: SkyWest flying as United Express is United. This is not a timetable, and it misses flights where few volunteers listen, such as much of China and Africa. Check with the airline before you plan around a route.</Text>
      <Text style={T.text}>Contains information from <Out to="https://www.adsb.lol/">adsb.lol</Out>, which is made available under the <Out to="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License (ODbL)</Out></Text>
      <Text style={T.text}>Flight times in Explore are the usual time in the air of the flights that were tracked, not the scheduled time, which is longer. Where too few were seen from end to end, the time is unknown. Who is in which alliance is checked by hand.</Text>
      <Text style={T.text}>Airports: <Out to="https://whatflieswhere.com/data">WhatFliesWhere</Out> (CC BY 4.0), shortened, with some names changed</Text>
      <Text style={T.text}>Callsigns: <Out to="https://vrs-standing-data.adsb.lol/">VRS standing data</Out> (CC0). Airline names: <Out to="https://www.wikidata.org/">Wikidata</Out> (CC0). US regional flights: <Out to="https://www.transtats.bts.gov/">Bureau of Transportation Statistics</Out></Text>
      <Head>Where the weather comes from</Head>
      <Text style={T.text}><Out to="https://meteostat.net/">Meteostat</Out> and its <Out to="https://meteostat.net/docs/providers">data providers</Out>, such as NOAA, Deutscher Wetterdienst and Environment Canada (<Out to="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Out>). Changed: averages of the nearest weather stations from 1991 to 2020, some worked out from at least 10 years of daily figures (15 for rain), rounded. They say what a month is usually like, and are not a forecast.</Text>
      <Head>Where the trains come from</Head>
      <Text style={T.text}>From timetables that railways and volunteers publish. All but one that nobody updates are read again every week. They show one ordinary week of long-distance trains; local and most regional trains are left out, and so are some railways. The same train in two timetables is counted once, and one that is cut at a border is joined up. Some names and times were corrected. Planned works and strikes aren't in it, so check with the railway before you plan around a train.</Text>
      {credits === "failed" ? <Text style={T.text}>We couldn't read the list of timetables from this phone. It is also under licenses and credits, below.</Text> : credits.map(([cc, source, license]) => <Linked key={cc + source} text={`${countryName(cc)}: ${source} (${license})`} />)}
      <Text style={T.text}>Trains that cross from one of these into another are put together, and that file is under the ODbL.</Text>
      <Text style={T.text}>Which town each station is in: <Out to="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</Out>, <Out to="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</Out> (ODbL)</Text>
      <Head>The map</Head>
      <Text style={T.text}><Out to="https://openfreemap.org/">OpenFreeMap</Out>, <Out to="https://www.openmaptiles.org/">© OpenMapTiles</Out>, data from <Out to="https://www.openstreetmap.org/copyright">OpenStreetMap</Out>, drawn by <Out to="https://maplibre.org/">MapLibre</Out></Text>
      <Text style={T.text}>What was changed, and how to reuse it: <Out to="https://github.com/ethanasm/pinpoints/blob/main/NOTICE.md">licenses and credits</Out>.</Text>
      <Head>The code in this app</Head>
      <Button quiet onPress={() => router.push("/licenses")}>License texts</Button>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row" },
  title: { fontSize: 29, marginTop: 8 },
  head: { fontSize: 19, marginTop: 12 },
  link: { color: C.deep, textDecorationLine: "underline" },
});
