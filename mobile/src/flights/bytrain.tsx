// The trains with a flight route, as on the site. They come after the flights, or not at all, and the flights never wait for them.
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Spot } from "../../../web/src/flights/net.ts";
import { trainsThere, type TrainsThere } from "../../../web/src/trains/there.ts";
import { writeTrains } from "../../../web/src/trains/view.ts";
import { weekday } from "../../../web/src/trains/words.ts";
import { Row } from "../side/rows.tsx";
import { T } from "../theme.ts";
import { openTrains, trainSource } from "../trains/store.ts";

/** Lets the route be drawn, and its screen slide in, before the trains are read or looked through. */
const WAIT = 600;

/** For a route. Without both its ends the trains aren't even read. */
export function useTrainsThere(from: Spot | undefined, to: Spot | undefined): TrainsThere | null {
  const now = trainSource.use();
  const net = typeof now === "string" ? undefined : now.net;
  const key = from && to ? `${from.code} ${to.code}` : "";
  const [found, setFound] = useState<{ key: string; trains: TrainsThere } | null>(null);
  const waited = useRef("");
  useEffect(() => {
    if (!from || !to) return;
    const later = setTimeout(() => {
      waited.current = key;
      if (net) setFound({ key, trains: trainsThere(net, from, to, weekday()) });
      else void trainSource.load();
    }, waited.current === key ? 30 : WAIT);
    return () => clearTimeout(later);
  }, [net, key]);
  return found && found.key === key ? found.trains : null;
}

/** The trains between the same two cities. */
export function ByTrain({ trains }: { trains: TrainsThere | null }) {
  const router = useRouter();
  if (!trains || !(trains.rows.length || trains.notes.length)) return null;
  return (
    <View style={s.part}>
      <Text accessibilityRole="header" style={[T.head, s.title]}>{trains.heading}</Text>
      {trains.rows.map(({ key, go, ...row }) => <Row key={key} {...row} strong onPress={() => openTrains(router, writeTrains(go))} />)}
      {trains.notes.map((n) => <Text key={n.title} style={[T.sub, s.pad]}>{n.title} {n.text}</Text>)}
    </View>
  );
}

const s = StyleSheet.create({
  part: { gap: 4, paddingTop: 22 },
  title: { fontSize: 19, paddingHorizontal: 20, paddingBottom: 2 },
  pad: { paddingHorizontal: 20, paddingVertical: 6 },
});
