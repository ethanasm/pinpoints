// An airport, a route or an airline: its flights on the map, and the list over it. What it shows is in its address.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CHAINS, type ChainId } from "../../../../shared/chains.ts";
import { aChain, hotelsOf, shortChain } from "../../../../web/src/filter.ts";
import { nearOf, overlap, type Airport, type Net, type Spot } from "../../../../web/src/flights/net.ts";
import { airlinePage, airportPage, airportWords, HOTEL, legWords, placeWords, routePage, stopWords, type Page } from "../../../../web/src/flights/page.ts";
import { START, writeFlights, type View as Shown } from "../../../../web/src/flights/view.ts";
import { age, aWeek, count, gap, holiday, span } from "../../../../web/src/flights/words.ts";
import { flightItem } from "../../../../web/src/saved.ts";
import { ByTrain, useTrainsThere } from "../../../src/flights/bytrain.tsx";
import { flightSource, showing, viewOf } from "../../../src/flights/store.ts";
import { listParam, writeList } from "../../../src/list.ts";
import { PickMenu, type Picking } from "../../../src/menu.tsx";
import { Ends } from "../../../src/side/ends.tsx";
import { Results, type Section } from "../../../src/side/results.tsx";
import { Empty, Note, Segments } from "../../../src/side/rows.tsx";
import { openHotels } from "../../../src/store.ts";
import { C, NEXT, T } from "../../../src/theme.ts";
import { Track } from "../../../src/track.tsx";
import { Button, Pill, Say } from "../../../src/ui.tsx";

export default function Show() {
  const router = useRouter();
  const { at } = useLocalSearchParams<{ at: string }>();
  const { top } = useSafeAreaInsets();
  const now = flightSource.use();
  useEffect(() => void flightSource.load(), []);
  const view = useMemo(() => viewOf(at), [at]);
  const say = (title: string, button?: string, onPress = () => {}) => <View style={[s.page, { paddingTop: top + 20 }]}><Say title={title}>{button && <Button onPress={onPress}>{button}</Button>}</Say></View>;
  if (now === "loading") return say("Loading flights…");
  if (now === "failed") return say("We couldn't read the flights.", "Try again", () => void flightSource.load());
  const { net } = now;
  const [from, to, airline] = [net.spot(view.from), net.spot(view.to), net.airlines.get(view.airline)];
  const search = () => router.replace("/flights/find");
  if (age(net.to) === "gone") return say(`Flights are out of date. The last ones on this phone are from ${span(net.from, net.to)}, too long ago to go by.`, "Go back", () => router.dismissTo("/flights"));
  if ((view.from && !from) || (view.to && !to)) return say("We don't know that airport.", "Search again", search);
  if (view.airline && !airline) return say("That airline wasn't tracked flying any route regularly in the last four weeks.", "Search again", search);
  if (!from && !airline) return say("There is nothing here.", "Search again", search);
  // A city and one of its own airports are no route.
  return <Showing net={net} view={to && overlap(from!, to) ? { ...view, to: "" } : view} />;
}

interface Body {
  page: Page;
  sections: Section[];
  /** Above the list, and under it. */
  before?: React.ReactNode;
  after?: React.ReactNode;
  onPick: (code: string) => void;
}
interface Ways {
  /** Another search, on a screen of its own. */
  go: (patch: Partial<Shown>) => void;
  /** The same search, shown another way. */
  tweak: (patch: Partial<Shown>) => void;
  hotels: (place: string, chain: ChainId | "") => void;
}

const Gap = ({ airports }: { airports: Airport[] }) => { const missing = gap(airports); return missing && <Note title={missing.title} text={missing.text} />; };

function airport(net: Net, from: Spot, view: Shown, { go, tweak }: Ways): Body {
  const { airline: code, chain } = view;
  const airline = net.airlines.get(code);
  const page = airportPage(net, from, view);
  const { all, list, airlines, who, groups } = page;
  const toPlace = (to: string) => go({ to, by: "place" });
  const nothing = !all.length;
  return {
    page,
    onPick: (to) => { if (!from.airports.some((a) => a.code === to)) toPlace(to); },
    sections: airlines
      ? [{ key: "airlines", title: "Most flights first", data: who.map(({ airline, places, n }) => ({ key: airline.code, name: airline.name, sub: count(places, "destination"), right: aWeek(n), onPress: () => go({ airline: airline.code, by: "place" }) })) }]
      : groups.map(([country, ds]) => ({ key: country, title: country, right: ds.length.toLocaleString("en-US"), data: ds.map((d) => ({ key: d.to.code, ...placeWords(d, chain, code), onPress: () => toPlace(d.to.code) })) })),
    before: (
      <>
        {!airline && !nothing && <Segments now={airlines ? "airline" : "place"} all={[["place", "Destinations"], ["airline", "Airlines"]]} onPick={(by) => tweak({ by })} />}
        <Gap airports={from.airports} />
        {airline && <View style={s.pad}><Button quiet onPress={() => go({ from: "", to: "", by: "place" })}>{`See all of ${airline.name}'s routes`}</Button></View>}
        {nothing && <Empty text={airline ? `${airline.name} wasn't tracked flying from here regularly.` : "Either no airline flies from here regularly now, or nobody nearby was tracking planes."}>{airline && <Button onPress={() => tweak({ airline: "" })}>See every airline</Button>}</Empty>}
        {!nothing && !airlines && chain && !list.length && <Empty text={`None of these places has ${aChain(chain)} within ${HOTEL} miles of the airport.`}><Button onPress={() => tweak({ chain: "" })}>{`Show all ${count(all.length, "destination")}`}</Button></Empty>}
      </>
    ),
  };
}

function route(net: Net, from: Spot, to: Spot, view: Shown, { go, tweak, hotels }: Ways): Body {
  const page = routePage(net, from, to, view);
  const { stops } = page;
  return {
    page,
    onPick: (code) => { if (stops.some((stop) => stop.hub.code === code)) go({ to: code, airline: "" }); },
    sections: page.pairs.length
      ? page.pairs.map((p) => ({ key: p.key, title: p.heading, right: p.right, data: p.legs.map((l) => ({ key: p.key + l.airline.code, ...legWords(net, l), onPress: () => go({ ...START, airline: l.airline.code, chain: view.chain }) })) }))
      : stops.length ? [{ key: "stops", title: "One stop, same airline", right: String(stops.length), data: stops.slice(0, 40).map((stop) => ({ key: stop.airline.code + stop.hub.code, ...stopWords(stop), onPress: () => go({ to: stop.hub.code, airline: "" }) })) }] : [],
    before: (
      <>
        {!page.city && <Gap airports={page.mains} />}
        {!page.pairs.length && <Empty text={page.why}>{page.others && <Button onPress={() => tweak({ airline: "" })}>See airlines that fly nonstop</Button>}</Empty>}
      </>
    ),
    after: (
      <>
        <Track travelers={[page.pairs.map(({ legs }) => ({ from: legs[0]!.from, to: legs[0]!.to, legs, n: legs.reduce((n, l) => n + l.n, 0) }))]} airline={net.airlines.get(view.airline)} back={writeFlights(view)} />
        <Ends to={to} page={page} chain={view.chain} chains={view.near ?? (view.chain ? [view.chain] : [])} onOpen={hotels} />
      </>
    ),
  };
}

function whole(net: Net, code: string, view: Shown, { go, tweak }: Ways): Body {
  const { chain } = view;
  const page = airlinePage(net, code, view);
  const show = (from: string) => go({ from, airline: net.leaves(code, from) ? code : "" });
  return {
    page,
    onPick: show,
    sections: page.list.length ? [{ key: "airports", title: chain ? `Most ${hotelsOf(shortChain(chain))} first` : "Most destinations first", data: page.list.map((a) => ({ key: a.airport.code, ...airportWords(a, chain), onPress: () => show(a.airport.code) })) }] : [],
    before: !page.list.length && <Empty text="None of them."><Button onPress={() => tweak({ chain: "" })}>{`Show all ${count(page.total, "airport")}`}</Button></Empty>,
  };
}

function menuFor(kind: "airline" | "from" | "chain", net: Net, view: Shown, { tweak }: Ways): Picking {
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  if (kind === "chain") {
    const places = to ? to.airports : from ? net.destinations(from, view.airline).map((d) => d.to) : net.whole(view.airline).airports.map((a) => a.airport);
    return {
      title: "Hotels near the airport", any: "Any hotel program", now: view.chain, onPick: (key) => tweak({ chain: key as ChainId | "", near: [] }),
      unit: to ? `Hotels within ${HOTEL} miles of ${to.label}` : `Places with that program within ${HOTEL} miles of the airport`,
      choices: CHAINS.map((c) => { const count = to ? Math.max(...places.map((a) => nearOf(a, c.id))) : places.filter((a) => nearOf(a, c.id)).length; return { key: c.id, name: c.name, chain: c.id, count, off: !count }; }),
    };
  }
  if (kind === "from") {
    return {
      title: `Where ${net.airlines.get(view.airline)!.name} flies from`, any: "From anywhere", now: view.from, onPick: (key) => tweak({ from: key }), unit: "Destinations from each",
      choices: net.whole(view.airline).airports.filter((a) => a.places).map(({ airport, places }) => ({ key: airport.code, name: `${airport.label} ${airport.code}`, count: places })),
    };
  }
  return {
    title: "Airlines", any: "All airlines", now: view.airline, onPick: (key) => tweak({ airline: key, by: "place" }), unit: to ? "Flights a week" : `Destinations from ${from!.label}`,
    choices: to
      ? [...new Set(net.between(from!, to).flatMap((p) => p.legs.map((l) => l.airline)))].map((a) => { const count = net.between(from!, to, a.code).reduce((n, p) => n + p.n, 0); return { key: a.code, name: a.name, ...(count && { count }) }; })
      : net.airlinesFrom(from!).map(({ airline, places }) => ({ key: airline.code, name: airline.name, count: places })),
  };
}

function Showing({ net, view }: { net: Net; view: Shown }) {
  const router = useRouter();
  const [menu, setMenu] = useState<"airline" | "from" | "chain" | "">("");
  const [from, to, flown] = [net.spot(view.from), net.spot(view.to), net.airlines.get(view.airline)];
  const ways: Ways = useMemo(() => ({
    go: (patch) => router.push(showing({ ...view, ...patch })),
    tweak: (patch) => router.setParams(showing({ ...view, ...patch }).params),
    // In the new look they open over the route, so that Back leads to the same spot in it.
    hotels: (place, chain) => { if (NEXT) router.push({ pathname: "/flights/hotels", params: listParam(writeList(place, { chains: new Set(chain ? [chain] : []), brands: new Set() })) }); else openHotels(router, place, chain); },
  }), [view]);
  const { page, sections, before, after, onPick } = useMemo(() => (from && to ? route(net, from, to, view, ways) : from ? airport(net, from, view, ways) : whole(net, view.airline, view, ways)), [net, view]);
  const trains = useTrainsThere(from && to ? from : undefined, to);
  const picking = useMemo(() => (menu ? menuFor(menu, net, view, ways) : undefined), [menu, net, view]);
  const name = from && to ? `${from.label} to ${to.label}` : from ? from.label : flown!.name;
  return (
    <>
      <Results name={name} hint={from && !to ? "Add a destination" : "Change"} action={from && !to ? "Add" : "Change"} onFind={() => router.push({ pathname: "/flights/find", params: showing(view).params })}
        pills={(
          <>
            {from ? <Pill on={!!flown} onPress={() => setMenu("airline")}>{flown?.name ?? "All airlines"}</Pill> : <Pill on={false} onPress={() => setMenu("from")}>From anywhere</Pill>}
            <Pill on={!!view.chain} onPress={() => setMenu("chain")}>{view.chain ? shortChain(view.chain) : "Hotel program"}</Pill>
          </>
        )}
        title={page.brief} onClear={page.clear ? () => ways.tweak({ chain: "" }) : undefined} item={flightItem(view, name, flown?.name)}
        scene={page.scene} curved closest={7} credit="Flights: adsb.lol (ODbL). " onCredit={() => router.push("/flights/about")} onPick={onPick}
        list={`${view.from} ${view.to} ${view.airline} ${view.chain} ${view.by}`} sections={sections}
        before={<>{age(net.to) === "old" && <Note title={`These flights are from ${span(net.from, net.to)}.`} text="Newer ones download by themselves when you're online." />}{before}</>}
        after={<><ByTrain trains={trains} />{after}<Text style={[T.sub, s.foot]}>{page.foot ? `${page.foot} ` : ""}Flights tracked {span(net.from, net.to)}{holiday(net) ? ", a holiday week, so other weeks may differ" : ""}. Counts are approximate.{trains?.foot ? ` ${trains.foot}` : ""}</Text></>} />
      <PickMenu menu={picking} onClose={() => setMenu("")} />
    </>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.panel },
  pad: { paddingHorizontal: 20, paddingVertical: 6 },
  foot: { paddingHorizontal: 20, paddingTop: 14 },
});
