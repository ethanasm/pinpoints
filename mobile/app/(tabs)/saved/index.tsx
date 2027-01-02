// The Saved tab: the places, hotels, flights and trains someone keeps.
import type { SFSymbol } from "expo-symbols";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { chainOf } from "../../../../shared/data.ts";
import { ringOf } from "../../../../shared/geo.ts";
import { Data } from "../../../../web/src/data.ts";
import { readFlights } from "../../../../web/src/flights/view.ts";
import { flightLine, trainLine } from "../../../../web/src/said.ts";
import { openHotelAt, sayTrain } from "../../../../web/src/saved/page.ts";
import { hotelOf, kindOf, placeOf, type Kind, type Saved } from "../../../../web/src/saved.ts";
import { readTrains } from "../../../../web/src/trains/view.ts";
import { brandAndChain, hotels as count } from "../../../../web/src/text.ts";
import { readView } from "../../../../web/src/url.ts";
import { flightSource, openFlights } from "../../../src/flights/store.ts";
import { Heart } from "../../../src/heart.tsx";
import { Icon } from "../../../src/icons.tsx";
import { lookAgain, useFound, useKept, useUnread } from "../../../src/keep.ts";
import { yours } from "../../../src/mine.ts";
import { TABS } from "../../../src/stage.tsx";
import { openPlace, setFilters, useMine, useStore } from "../../../src/store.ts";
import { C, NEXT, T } from "../../../src/theme.ts";
import { openTrains, outOfDate, trainSource } from "../../../src/trains/store.ts";
import { Button, Swatch } from "../../../src/ui.tsx";

const KINDS: [Kind, string][] = [["places", "Places"], ["hotels", "Hotels"], ["flights", "Flights"], ["trains", "Trains"]];

const NOTHING: Saved[] = [];

interface Line {
  icon?: SFSymbol;
  name?: string;
  sub: string;
  /** Left out when there is nothing left to open. */
  open?: () => void;
}

/** What the data says about each, worked out one at a time so that the screen never waits for all of them. */
function useSaid<N>(net: N | undefined, items: Saved[], kind: Kind, line: (net: N, at: string) => string | null): Record<string, string | null> {
  const [made, setMade] = useState<{ net: N | undefined; all: Record<string, string | null> }>({ net: undefined, all: {} });
  const said = made.net === net ? made.all : {};
  const next = net && items.find((s) => kindOf(s.at) === kind && said[s.at] === undefined)?.at;
  useEffect(() => {
    if (!net || !next) return;
    const timer = setTimeout(() => {
      const own = line(net, next);
      setMade((was) => ({ net, all: { ...(was.net === net && was.all), [next]: own } }));
    }, 20);
    return () => clearTimeout(timer);
  }, [net, next]);
  return said;
}

/** In the new look a train's row also says which way it goes, as each way is saved by itself. */
const trainWords: typeof trainLine = NEXT ? (net, at) => (readTrains(at).line ? sayTrain(net, at).line : trainLine(net, at)) : trainLine;

/** What each row says and opens, from the newest data once that is read. */
function useLines(items: Saved[]) {
  const router = useRouter();
  const own = useMine();
  const { data } = useStore();
  const found = useFound(data, items);
  const [flights, trains] = [flightSource.use(), trainSource.use()];
  const [flies, rides] = [items.some((s) => kindOf(s.at) === "flights"), items.some((s) => kindOf(s.at) === "trains")];
  useEffect(() => { if (flies) void flightSource.load(); }, [flies]);
  useEffect(() => { if (rides) void trainSource.load(); }, [rides]);
  const planes = useSaid(typeof flights === "string" ? undefined : flights.net, items, "flights", flightLine);
  const rails = useSaid(typeof trains === "string" || outOfDate(trains.net) ? undefined : trains.net, items, "trains", trainWords);
  return (item: Saved): Line => {
    const { at, note } = item;
    const kind = kindOf(at);
    // For one place the note says which of that name it is, so it stays.
    const under = (said: string | null | undefined, one: boolean, gone: string) => (said === null ? gone : one && said ? `${note}, ${said}` : said || note);
    if (kind === "places") {
      const place = data instanceof Data ? data.place(placeOf(at)) : undefined;
      if (data instanceof Data && !place) return { icon: "mappin.and.ellipse", sub: "We have no hotels here any more" };
      return { icon: "mappin.and.ellipse", sub: [note, place && !place.box && count(place.count)].filter(Boolean).join(", "), open: () => openPlace(router, placeOf(at), yours(own)) };
    }
    if (kind === "hotels") {
      const hotel = found === "failed" ? undefined : found.get(at);
      if (hotel === null) return { sub: "No longer on our list, so it may have closed" };
      const said = hotel ? brandAndChain(hotel) : note;
      const spot = hotel ? [hotel.lat, hotel.lon] as const : item.spot;
      const list = NEXT && item.via && spot ? readView(openHotelAt(at, spot, item.via, hotel)) : undefined;
      const airport = list && ringOf(list.active);
      // Back to the list of the airport it was saved from, unless it has moved away from there.
      if (airport?.code) return { ...(hotel && { name: hotel.name }), sub: `${said}, near ${airport.code}`, open: () => { setFilters({ chains: new Set(list!.chains), brands: new Set(list!.brands) }); router.push({ pathname: "/saved/near", params: { id: list!.active, hotel: hotelOf(at) } }); } };
      return { ...(hotel && { name: hotel.name }), sub: said, open: () => router.push({ pathname: "/saved/hotels", params: { hotel: hotelOf(at) } }) };
    }
    if (kind === "flights") {
      const { from, to } = readFlights(at);
      return { icon: from && !to ? "mappin.and.ellipse" : "airplane", sub: under(planes[at], !!from && !to, "Not in the latest flights"), open: () => openFlights(router, at) };
    }
    const { from, to } = readTrains(at);
    return { icon: "tram.fill", sub: under(rails[at], !!from && !to, "Not in the latest timetables"), open: () => openTrains(router, at) };
  };
}

function Row({ item, line: { icon, name = item.name, sub, open } }: { item: Saved; line: Line }) {
  return (
    <View style={s.row}>
      <Pressable testID="saved" accessibilityRole="button" accessibilityLabel={`${name}, ${sub}`} disabled={!open} onPress={open} style={({ pressed }) => [s.open, pressed && { backgroundColor: C.hover }]}>
        <View style={s.mark}>{icon ? <Icon name={icon} size={19} /> : <Swatch chain={chainOf(hotelOf(item.at))} />}</View>
        <View style={s.words}><Text style={T.bold}>{name}</Text>{!!sub && <Text style={T.sub}>{sub}</Text>}</View>
      </Pressable>
      <Heart item={item} />
    </View>
  );
}

export default function SavedList() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const kept = useKept();
  const unread = useUnread();
  const items = kept ?? NOTHING;
  const lineOf = useLines(items);
  return (
    <ScrollView style={s.page} contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + TABS + 16, gap: 14 }}>
      <Text accessibilityRole="header" style={[T.head, s.title]}>Saved</Text>
      {!kept ? null : unread ? (NEXT
        ? <View style={s.empty}><Text style={[T.text, s.how]}>We couldn't read what you saved. Nothing was deleted.</Text><Button onPress={lookAgain}>Try again</Button></View>
        : <Text style={[T.text, s.how]}>We couldn't read what you saved. Close Pinpoints and open it again.</Text>) : items.length ? KINDS.map(([kind, title]) => {
        const own = items.filter((item) => kindOf(item.at) === kind);
        return !!own.length && (
          <View key={kind}>
            <View style={s.head}>
              <Text accessibilityRole="header" style={[T.head, s.kind]}>{title}</Text>
              {kind === "hotels" && own.length > 1 && <Pressable accessibilityRole="button" hitSlop={12} onPress={() => router.push("/saved/hotels")}><Text style={[T.bold, { color: C.deep }]}>See on a map</Text></Pressable>}
            </View>
            {own.map((item) => <Row key={item.at} item={item} line={lineOf(item)} />)}
          </View>
        );
      }) : (
        <View style={s.empty}>
          <View style={s.big}><Icon name="heart.fill" size={34} color={C.coral} /></View>
          <Text style={[T.head, s.none]}>Keep what you find</Text>
          <Text style={[T.text, s.how]}>Tap the heart on any hotel, place, flight or train, and it's here the next time you plan a trip. It works without a connection.</Text>
          <Button icon="bed.double.fill" style={s.go} onPress={() => router.navigate("/")}>Find hotels</Button>
          <Button quiet icon="airplane" style={s.go} onPress={() => router.navigate("/flights")}>Look at flights</Button>
          <Button quiet icon="tram.fill" style={s.go} onPress={() => router.navigate("/trains")}>Look at trains</Button>
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { backgroundColor: C.panel },
  title: { fontSize: 33, lineHeight: 39, paddingHorizontal: 20 },
  head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10, paddingHorizontal: 20, paddingBottom: 4 },
  kind: { fontSize: 20 },
  row: { flexDirection: "row", alignItems: "center", paddingLeft: 10, paddingRight: 12 },
  open: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 15 },
  mark: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: C.tint },
  words: { flex: 1, gap: 1 },
  empty: { alignItems: "center", paddingHorizontal: 20, paddingTop: 48, gap: 12 },
  big: { width: 76, height: 76, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: C.tint },
  none: { fontSize: 23, marginTop: 4 },
  how: { textAlign: "center", color: C.soft, marginBottom: 10 },
  go: { alignSelf: "stretch" },
});
