// The trains with a flight route, as on the site. They come after the flights, or not at all, and the flights never wait for them.
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Spot } from "../../../web/src/flights/net.ts";
import { trainsThere, type TrainRow, type TrainsThere } from "../../../web/src/trains/there.ts";
import { writeTrains, type View as Shown } from "../../../web/src/trains/view.ts";
import { weekday } from "../../../web/src/trains/words.ts";
import { Row } from "../side/rows.tsx";
import { T } from "../theme.ts";
import { openTrains, trainSource } from "../trains/store.ts";
import { Button } from "../ui.tsx";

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

function Rows({ rows }: { rows: TrainRow[] }) {
  const router = useRouter();
  return <>{rows.map(({ key, go, ...row }) => <Row key={key} {...row} strong onPress={() => openTrains(router, writeTrains(go))} />)}</>;
}
const Title = ({ children }: { children: string }) => <Text accessibilityRole="header" style={[T.head, s.title]}>{children}</Text>;

/** The way there by train, for beside the flights. */
export const ByTrain = ({ trains }: { trains: TrainsThere | null }) => (trains?.way ? <View style={s.part}><Title>By train</Title><Rows rows={[trains.way]} /></View> : null);

/** The routes from where the flight lands. */
export function TrainsFrom({ trains }: { trains: TrainsThere | null }) {
  const router = useRouter();
  if (!trains) return null;
  const { from, notes, foot } = trains;
  if (!from && !notes.length && !foot) return null;
  const all = (go: Shown) => openTrains(router, writeTrains(go));
  return (
    <View style={s.part}>
      {from ? <><Title>{from.heading}</Title><Rows rows={from.rows} /><View style={s.pad}><Button quiet onPress={() => all(from.go)}>{from.all}</Button></View></> : !!notes.length && <Title>Trains</Title>}
      {notes.map((n) => <Text key={n.title} style={[T.sub, s.pad]}>{n.title} {n.text}</Text>)}
      {!!foot && <Text style={[T.sub, s.pad]}>{foot}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  part: { gap: 4, paddingTop: 22 },
  title: { fontSize: 19, paddingHorizontal: 20, paddingBottom: 2 },
  pad: { paddingHorizontal: 20, paddingVertical: 6 },
});
