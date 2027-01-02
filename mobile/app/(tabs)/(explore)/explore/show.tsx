// Everywhere nonstop from one place or two, and one of those places opened over the list. What it shows is in its address.
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ChainId } from "../../../../../shared/chains.ts";
import { anyOf, cardOf, explorePage, mayFit, missed, MONTHS, plainView, rowWords, took, type ExplorePage, type Know } from "../../../../../web/src/explore/page.ts";
import { ALLIANCES, writeExplore, type View as Asked } from "../../../../../web/src/explore/view.ts";
import type { Place } from "../../../../../web/src/flights/explore.ts";
import { START as NO_FLIGHTS, writeFlights } from "../../../../../web/src/flights/view.ts";
import { age, count, gap, holiday, span } from "../../../../../web/src/flights/words.ts";
import { flightItem } from "../../../../../web/src/saved.ts";
import { ExploreMenus, type Menu } from "../../../../src/explore/menus.tsx";
import { PlaceCard } from "../../../../src/explore/place.tsx";
import { sceneTo } from "../../../../src/explore/scene.ts";
import { PRO, showing, useUnit, viewOf } from "../../../../src/explore/store.ts";
import { flightSource, openFlights } from "../../../../src/flights/store.ts";
import { Heart } from "../../../../src/heart.tsx";
import { listParam, writeList } from "../../../../src/list.ts";
import { Results } from "../../../../src/side/results.tsx";
import { Empty, Note } from "../../../../src/side/rows.tsx";
import { C, T } from "../../../../src/theme.ts";
import { Track } from "../../../../src/track.tsx";
import { Button, Pill, Say } from "../../../../src/ui.tsx";

export default function Show() {
  const router = useRouter();
  const { at } = useLocalSearchParams<{ at: string }>();
  const { top } = useSafeAreaInsets();
  const now = flightSource.use();
  useEffect(() => void flightSource.load(), []);
  const view = useMemo(() => viewOf(at), [at]);
  const page = useMemo(() => (typeof now === "string" ? null : explorePage(now, view, PRO)), [now, view]);
  const say = (title: string, button?: string, onPress = () => {}) => <View style={[s.page, { paddingTop: top + 20 }]}><Say title={title}>{button && <Button onPress={onPress}>{button}</Button>}</Say></View>;
  if (now === "loading") return say("Loading flights…");
  if (now === "failed") return say("We couldn't read the flights.", "Try again", () => void flightSource.load());
  if (age(now.net.to) === "gone") return say(`Flights are out of date. The last ones on this phone are from ${span(now.net.from, now.net.to)}, too long ago to go by.`, "Go back", () => router.dismissTo("/"));
  if (!page) return say("We don't know that airport.", "Search again", () => router.replace("/explore/find"));
  if (!view.to) return <Places know={now} page={page} view={view} />;
  const place = page.all.find((p) => p.code === view.to);
  return place ? <Opened know={now} page={page} view={view} place={place} /> : say("That place doesn't match this search.", "See what does", () => router.replace(showing({ ...view, to: "" })));
}

interface Shown { know: Know; page: ExplorePage; view: Asked }
const CREDIT = "Flights: adsb.lol (ODbL). ";
const WEATHER = "Weather: Meteostat (CC BY 4.0). ";
const creditOf = ({ know, view }: Shown) => CREDIT + (view.month && know.climate.there ? WEATHER : "");
const about = "/explore/about" as const;
const Foot = ({ net }: Pick<Know, "net">) => <Text style={[T.sub, s.foot]}>Flights tracked {span(net.from, net.to)}{holiday(net) ? ", a holiday week, so other weeks may differ" : ""}. Counts are approximate, and times are in the air, not gate to gate.</Text>;

function Places({ know, page, view }: Shown) {
  const router = useRouter();
  const navigation = useNavigation();
  const unit = useUnit();
  const [menu, setMenu] = useState<Menu>("");
  // This screen's own address, and not that of whichever is in front.
  const change = (to: Asked) => navigation.setParams({ at: writeExplore({ ...to, to: "" }) } as never);
  const tweak = (patch: Partial<Asked>) => change({ ...view, ...patch });
  const open = (to: string) => router.push(showing({ ...view, to }));
  const { net, extra, climate } = know;
  const line = net.airlines.get(view.airline)?.name ?? (extra.alliances ? ALLIANCES.find(([id]) => id === view.alliance)?.[1] : undefined);
  const month = view.month ? MONTHS[view.month - 1]! : "";
  const missing = gap(page.from.flatMap((f) => f.airports));
  const may = mayFit(page);
  const rows = useMemo(() => page.shown.map((place) => {
    const { name, tag, sub, right } = rowWords(know, place, page.from, view, unit);
    return { key: place.code, name, tag, sub, right: right.replace(/^≈(.*)\/wk$/, "about $1 a week"), onPress: () => open(place.code) };
  }), [know, page, unit]);
  const helps = page.loosen.filter((l) => l.n).slice(0, 4);
  return (
    <>
      <Results name={page.from.map((f) => f.label).join(" and ")} hint={page.from.length > 1 ? "Change" : "Add a 2nd city"} action={page.from.length > 1 ? "Change" : "Add"} onFind={() => router.push({ pathname: "/explore/find", params: { at: writeExplore({ ...view, to: "" }) } })}
        pills={(
          <>
            <Pill on={view.chains.length > 0} onPress={() => setMenu("chain")}>{view.chains.length ? anyOf(view) : "Program"}</Pill>
            {extra.times && <Pill on={!!view.most} onPress={() => setMenu("time")}>{view.most ? `${took(view.most)} or less` : "Time"}</Pill>}
            {climate.there && <Pill on={!!month} onPress={() => setMenu("month")}>{month ? [month, view.warm && "warm", view.dry && "dry"].filter(Boolean).join(", ") : "Weather"}</Pill>}
            <Pill on={!!line} onPress={() => setMenu("airline")}>{line ?? "Airline"}</Pill>
          </>
        )}
        title={page.title} sub={page.sub} onClear={page.on ? () => change(plainView(view)) : undefined}
        scene={page.scene} curved closest={5.5} credit={creditOf({ know, page, view })} onCredit={() => router.push(about)}
        onPick={(code) => { const place = page.shown.find((p) => p.airports.some((a) => a.airport.code === code)); if (place) open(place.code); }}
        list={writeExplore(view)} sections={rows.length ? [{ key: "places", title: "Most flights first", data: rows }] : []}
        before={(
          <>
            {age(net.to) === "old" && <Note title={`These flights are from ${span(net.from, net.to)}.`} text="Newer ones download by themselves when you're online." />}
            {missing && <Note title={missing.title} text={missing.text} />}
            {page.ignored.length > 0 && <Note title={missed(page)} text="This phone's copy of the flights doesn't have that yet." />}
            {!page.all.length && (
              <Empty text={page.filtered ? "No nonstop routes match every active filter. Try changing one thing. Your other choices will stay." : "Either no airline flies from here regularly now, or nobody nearby was tracking planes."}>
                {helps.map((l, i) => <Button key={l.text} quiet={i > 0} onPress={() => change(l.view)}>{`${l.text} (${l.n.toLocaleString("en-US")})`}</Button>)}
                {page.on > 0 && <Button quiet onPress={() => change(plainView(view))}>Clear all filters</Button>}
              </Empty>
            )}
            {!!month && climate.there && page.all.length > 0 && <Empty><Text style={T.sub}>{`Typical ${month} weather: averages of ${climate.years?.join("–")}, not a forecast.`}</Text></Empty>}
          </>
        )}
        after={<>{!!may && <Empty text={may} />}<Foot net={net} /></>} />
      <ExploreMenus menu={menu} know={know} page={page} view={view} onChange={tweak} onClose={() => setMenu("")} />
    </>
  );
}

function Opened({ know, page, view, place }: Shown & { place: Place }) {
  const router = useRouter();
  const unit = useUnit();
  const card = useMemo(() => cardOf(know, place, page.from, view, unit), [know, place, page, view, unit]);
  const scene = useMemo(() => sceneTo(page, place), [page, place]);
  const saves = page.from.map((from) => flightItem({ ...NO_FLIGHTS, from: from.code, to: place.code, near: view.chains }, `${from.label} to ${place.label}`));
  const one = page.from.length === 1;
  const hotels = (area: string, chain: ChainId | "") => router.push({ pathname: "/explore/hotels", params: listParam(writeList(area, { chains: new Set(chain ? [chain] : []), brands: new Set() })) });
  // One program is a filter in Flights. Several are only what its hotels are about.
  const [first, ...more] = view.chains;
  const flights = (from: string) => openFlights(router, writeFlights({ ...NO_FLIGHTS, from, to: place.code, ...(more.length ? { near: view.chains } : first && { chain: first }) }));
  return (
    <Results name={page.tab} hint="" action="" pills={null} title={place.airports.length > 1 ? `${place.label}, ${count(place.airports.length, "airport")}` : place.label} sub={card.sub} item={one ? saves[0] : undefined}
      scene={scene} curved closest={5.5} credit={creditOf({ know, page, view })} onCredit={() => router.push(about)} onPick={() => {}} list={place.code} sections={[]}
      before={(
        <>
          <PlaceCard card={card} view={view} onHotels={hotels} />
          {page.from.map((from, i) => <View key={from.code} style={s.flights}><Button style={s.grow} onPress={() => flights(from.code)}>{`View flights${one ? "" : ` from ${from.label}`}`}</Button>{!one && <Heart item={saves[i]!} />}</View>)}
          <Track travelers={place.ways} airline={know.net.airlines.get(view.airline)} alliance={view.alliance} month={view.month} back={writeExplore(view)} />
        </>
      )}
      after={<Foot net={know.net} />} />
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.panel },
  foot: { paddingHorizontal: 20, paddingTop: 14 },
  flights: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingTop: 12 },
  grow: { flex: 1 },
});
