// A place, a route, a company or one of its trains: on the map, and the list over it. What it shows is in its address.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CHAINS, type ChainId } from "../../../../shared/chains.ts";
import { Data } from "../../../../web/src/data.ts";
import { aChain, chainName, hotelsOf, shortChain } from "../../../../web/src/filter.ts";
import { nearOf, nearTown, weekly, type Company, type Net, type Ride, type Spot } from "../../../../web/src/trains/net.ts";
import { companyPage, footOf, hotelsAt, keyOf, lostOf, lostPage, markOf, placePage, placeWords, routePage, servicePage, serviceWords, stationWords, throughWords, townWords, tripLabel, viewOfService, wayOf, type Lost, type Page } from "../../../../web/src/trains/page.ts";
import { trainItem } from "../../../../web/src/saved.ts";
import { sameTown } from "../../../../web/src/trains/search.ts";
import { isWhole, servicesOf, type Service } from "../../../../web/src/trains/service.ts";
import { START, type View as Shown } from "../../../../web/src/trains/view.ts";
import { count, often, weekday } from "../../../../web/src/trains/words.ts";
import { flightSource, openFlights } from "../../../src/flights/store.ts";
import { PickMenu, type Picking } from "../../../src/menu.tsx";
import { Results, type Entry, type Section } from "../../../src/side/results.tsx";
import { Empty, Nearby, Note, Segments } from "../../../src/side/rows.tsx";
import { openHotels, useStore } from "../../../src/store.ts";
import { C, NEXT, T } from "../../../src/theme.ts";
import { Compare, DayPicker, Facts, Itinerary, Legend, Remarks, Stops, Tip, TripRow } from "../../../src/trains/parts.tsx";
import { showing, trainSource, viewOf, type Router } from "../../../src/trains/store.ts";
import { Button, Pill, Round, Say } from "../../../src/ui.tsx";

export default function Show() {
  const router = useRouter();
  const { at } = useLocalSearchParams<{ at: string }>();
  const { top } = useSafeAreaInsets();
  const now = trainSource.use();
  const { data } = useStore();
  useEffect(() => void trainSource.load(), []);
  const view = useMemo(() => viewOf(at), [at]);
  const say = (title: string, button?: string, onPress = () => {}) => <View style={[s.page, { paddingTop: top + 20 }]}><Say title={title}>{button && <Button onPress={onPress}>{button}</Button>}</Say></View>;
  if (now === "loading") return say("Loading trains…");
  if (now === "failed") return say("We couldn't read the trains.", "Try again", () => void trainSource.load());
  const { net } = now;
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  const search = () => router.replace("/trains/find");
  // A place with no trains here can be one the hotels know, once their list is read.
  const gone = (view.from && !from && view.from) || (view.to && !to && view.to);
  const lost = gone && data instanceof Data ? lostOf(net, data.place(gone)) : undefined;
  if (gone && !lost) return data === "loading" ? say("Loading trains…") : say("We don't know that place.", "Search again", search);
  if (!gone && view.company && !net.companies.get(view.company)) return say("We don't have that train company's trains.", "Search again", search);
  if (!from && !view.company && !lost) return say("There is nothing here.", "Search again", search);
  // Two stations of one town are no route.
  return <Showing net={net} view={from && to && sameTown(from, to) ? { ...view, to: "" } : view} lost={lost} />;
}

interface Body {
  page: Page;
  sections: Section[];
  /** Above the list, and under it. */
  before?: ReactNode;
  after?: ReactNode;
  /** Of a train with a name, which way it goes, for what is saved. */
  way?: { back: boolean; run: string };
}
interface Ways {
  /** Another search, on a screen of its own. */
  go: (patch: Partial<Shown>) => void;
  /** The same search, shown another way. */
  tweak: (patch: Partial<Shown>) => void;
  /** The train whose stops are listed. */
  open: string;
  setOpen: (key: string) => void;
  router: Router;
}

const Hotels = ({ stations, chain, router }: { stations: Parameters<typeof hotelsAt>[0]; chain: Shown["chain"]; router: Router }) => {
  const near = hotelsAt(stations, chain);
  if (!near) return null;
  const { station, area } = near;
  const picked = chain && nearOf(station, chain) ? chain : "";
  return <Nearby title={`Hotels within a mile of ${station.label}`} near={station.near} chain={picked} button={`See ${picked ? hotelsOf(chainName(picked)) : "hotels"} near the station`} onOpen={(chain) => openHotels(router, area, chain)} />;
};

function place(net: Net, from: Spot, view: Shown, { go, tweak }: Ways): Body {
  const { chain } = view;
  const company = net.companies.get(view.company);
  const page = placePage(net, from, view);
  const { all, picked, by, through, counted } = page;
  const n = count(all.length, "place");
  const lists: [Shown["by"], string][] = [["", "Places"], ["route", "Routes"], ...(from.stations.length > 1 ? [["station", "Stations"] as [Shown["by"], string]] : [])];
  return {
    page,
    sections: by === "station" ? [{ key: "stations", title: "Most places first", data: page.own.map((own) => ({ key: own.station.id, ...stationWords(own), onPress: () => go({ from: own.station.id, by: "" }) })) }]
      : by === "route" ? (through.length ? [{ key: "routes", title: "Busiest first", right: counted && through.some((t) => isWhole(t.service)) ? "Stopping here, each way" : "", data: through.map((t) => ({ key: markOf(t.service), ...throughWords(t, counted), onPress: () => go(viewOfService(t.service, chain)) })) }] : [])
        : page.groups.map(([name, ds]) => ({ key: name, title: name, right: ds.length.toLocaleString("en-US"), data: ds.map((d) => ({ key: d.town.id, ...placeWords(net, from, d, chain), onPress: () => go({ to: d.town.id, by: "" }) })) })),
    before: (
      <>
        {!company && <Segments now={by === "place" ? "" : by} all={lists} onPick={(by) => tweak({ by })} />}
        {page.legend && by === "place" && !!all.length && <Legend />}
        <Remarks all={page.remarks} />
        {from.id !== from.town.id && <Empty><Button quiet onPress={() => go({ from: from.town.id })}>{`See every station in ${from.town.name}`}</Button></Empty>}
        {company && <Empty><Button quiet onPress={() => go({ from: "", to: "", by: "" })}>{`See all of ${company.name}'s trains`}</Button></Empty>}
        {!all.length && <Empty text={company ? `${company.name} has no long-distance train from here.` : "Trains end here, but none we have starts here."}>{company && <Button onPress={() => tweak({ company: "" })}>See every company</Button>}</Empty>}
        {by === "place" && !!all.length && !picked.length && chain && <Empty text={`None of these places has ${aChain(chain)} within a mile of the station.`}><Button onPress={() => tweak({ chain: "" })}>{`Show all ${n}`}</Button></Empty>}
      </>
    ),
  };
}

const TWO_TICKETS = "You may need two tickets, so leave time in case the first train is late.";

function route(net: Net, from: Spot, to: Spot, view: Shown, { go, tweak, open, setOpen, router }: Ways): Body {
  const day = view.day < 0 ? weekday() : view.day;
  const page = routePage(net, from, to, view, day, open);
  const { compare, pairs, trips, whole, ways, dayName } = page;
  const { chain } = view;
  const days: Entry = { key: "days", draw: () => <DayPicker now={day} onPick={(day) => { setOpen(""); tweak({ day }); }} /> };
  const toStop = (town: string) => go({ ...START, from: town, chain });
  return {
    page,
    sections: pairs.length ? [
      ...pairs.map((p): Section => ({ key: p.key, title: p.heading, right: p.right, data: p.rows.map(({ key, service, ...row }) => ({ key: p.key + key, ...row, onPress: () => go(viewOfService(service, chain)) })) })),
      {
        key: "trips", title: `${whole ? "Every train" : "Trains"} on a ${dayName}`, right: whole && trips.length ? String(trips.length) : "",
        data: [days, ...trips.map((trip): Entry => { const key = keyOf(trip); return { key, draw: () => <TripRow trip={trip} open={key === open} many={pairs.length > 1} chain={chain} onOpen={() => setOpen(key === open ? "" : key)} onStop={toStop} /> }; }),
          ...(trips.length ? [] : [{ key: "none", draw: () => <Empty text={`${whole ? "None" : "None that we have"} on a ${dayName}. Pick another day.`} /> }])],
      },
      ...(ways.length ? [{
        key: "changes", title: `One change, on a ${dayName}`,
        data: [...ways.map((way): Entry => ({ key: keyOf(way.first), draw: () => <Itinerary way={way} /> })), { key: "tip", draw: () => <Tip>{TWO_TICKETS}</Tip> }],
      }] : []),
    ] : [{
      key: "changes", title: `One change, on a ${dayName}`,
      data: [days, ...ways.map((way): Entry => ({ key: keyOf(way.first), draw: () => <Itinerary way={way} /> })),
        { key: "tip", draw: () => (ways.length ? <Tip>{TWO_TICKETS}</Tip> : <Empty text={`We didn't find a way there with one change on a ${dayName} either. It may take two, or a night on the way.`} />) }],
    }],
    before: (
      <>
        {compare && <Compare from={from} to={to} {...compare} onPlane={(at) => openFlights(router, at)} />}
        <Remarks all={page.remarks} />
        {page.others && <Empty text="Other companies go there without a change."><Button onPress={() => tweak({ company: "" })}>See direct trains</Button></Empty>}
      </>
    ),
    after: <Hotels stations={page.ends} chain={chain} router={router} />,
  };
}

function wholeCompany(net: Net, view: Shown, lost: boolean, { go, tweak }: Ways): Body {
  const { chain } = view;
  const page = companyPage(net, view.company, view);
  const { company, services, listed, picked } = page;
  return {
    page,
    sections: listed === "route"
      ? [{ key: "routes", title: "Busiest first", right: services.some(isWhole) ? "Each way" : "", data: services.map((x) => ({ key: x.id, ...serviceWords(x), right: isWhole(x) ? often(x.n) : "", onPress: () => go(viewOfService(x, chain)) })) }]
      : picked.length ? [{ key: "places", title: chain ? `Most ${hotelsOf(shortChain(chain))} first` : "Best connected", right: chain ? "" : "Direct to", data: picked.map((t) => ({ key: t.town.id, ...townWords(t, chain), onPress: () => go({ from: t.town.id, by: "" }) })) }] : [],
    before: (
      <>
        {lost && <Note title="That route isn't in this timetable." text={`It may have changed. These are all of ${company.name}'s.`} />}
        {!chain && <Segments now={listed} all={[["route", "Routes"], ["place", "Places"]]} onPick={(by) => tweak({ by: by === "place" ? "place" : "" })} />}
        <Remarks all={page.remarks} />
        {!picked.length && <Empty text="None of them."><Button onPress={() => tweak({ chain: "" })}>{`Show all ${page.places}`}</Button></Empty>}
      </>
    ),
  };
}

/** One route: its line, and every stop of one of its trains. */
function oneService(net: Net, service: Service, view: Shown, { go, tweak, open, setOpen }: Ways): Body {
  const page = servicePage(net, service, view, view.day < 0 ? weekday() : view.day, open);
  const { ends, company } = service;
  const { trips, trip, back } = page;
  const at = trip ? trips.indexOf(trip) : -1;
  const turn = (patch: Partial<Shown>) => { setOpen(""); tweak(patch); };
  return {
    page, sections: [], way: { back: page.both && back, run: wayOf(company.name, page) },
    before: (
      <>
        <Facts all={page.facts} />
        {page.tips.map((tip) => <Tip key={tip}>{tip}</Tip>)}
        <Remarks all={page.remarks} />
        {page.both && <Segments now={back ? "back" : "out"} all={[["out", `To ${ends[1].name}`], ["back", `To ${ends[0].name}`]]} onPick={(way) => turn({ back: way === "back" })} />}
        <DayPicker now={page.day} runs={page.runs} onPick={(day) => turn({ day })} />
        {trips.length > 1 && trip && (
          <View style={s.pick}>
            {at > 0 ? <Round icon="chevron.left" label="Earlier train" onPress={() => setOpen(keyOf(trips[at - 1]!))} /> : <View style={s.gap} />}
            <Text style={[T.bold, s.which]} accessibilityLiveRegion="polite">{tripLabel(trip)}</Text>
            {at < trips.length - 1 ? <Round icon="chevron.right" label="Later train" onPress={() => setOpen(keyOf(trips[at + 1]!))} /> : <View style={s.gap} />}
          </View>
        )}
        {trip ? <Stops trip={trip} chain={view.chain} onStop={(town) => go({ ...START, from: town, chain: view.chain })} /> : <Empty text={page.none} />}
        <Empty><Button quiet onPress={() => go({ ...START, company: company.id })}>{`See all of ${company.name}'s routes`}</Button></Empty>
      </>
    ),
  };
}

/** A place we have nothing for. */
function nothing(net: Net, lost: Lost, { router }: Ways): Body {
  const page = lostPage(net, lost);
  return {
    page, sections: [],
    before: (
      <>
        <Note {...page.note} />
        <Empty>
          {page.hotels && <Button onPress={() => openHotels(router, lost.id, "")}>{`See hotels in ${lost.name}`}</Button>}
          <Button quiet onPress={() => router.navigate("/flights")}>Look at flights</Button>
        </Empty>
        <Tip>{`We have trains in ${page.where}`}</Tip>
      </>
    ),
  };
}

type MenuKind = "company" | "from" | "line" | "chain";
function menuFor(kind: MenuKind, net: Net, view: Shown, { tweak, go }: Ways): Picking {
  const [from, to] = [net.spot(view.from), net.spot(view.to)];
  if (kind === "chain") {
    const line = view.line ? servicesOf(net, view.company).find((x) => x.id === view.line) : undefined;
    const counted = (chain: ChainId) => (to ? Math.max(...to.stations.map((x) => nearOf(x, chain))) : from ? net.destinations(from, view.company).filter((d) => nearTown(d, chain)).length
      : line ? new Set([...line.stops].filter((x) => nearOf(x, chain)).map((x) => x.town)).size : net.whole(view.company).towns.filter(({ town }) => town.stations.some((x) => nearOf(x, chain))).length);
    return {
      title: "Hotels near the station", any: "Any hotel program", now: view.chain, onPick: (key) => tweak({ chain: key as Shown["chain"] }),
      unit: to ? `Hotels within a mile of a station in ${to.town.name}` : "Places with that program within a mile of the station",
      choices: CHAINS.map((c) => { const count = counted(c.id); return { key: c.id, name: c.name, chain: c.id, count, off: !count }; }),
    };
  }
  if (kind === "from") {
    return {
      title: `Where ${net.companies.get(view.company)!.name} runs from`, any: "From anywhere", now: "", onPick: (key) => { if (key) go({ from: key, by: "" }); }, unit: "Places by direct train from each",
      choices: net.whole(view.company).towns.filter((t) => t.places).map(({ town, places }) => ({ key: town.id, name: town.name, count: places })),
    };
  }
  if (kind === "line") {
    return {
      title: `${net.companies.get(view.company)!.name} routes`, any: "All routes", now: view.line, onPick: (key) => tweak({ ...START, company: view.company, line: key, chain: view.chain }), unit: "Trains a week each way",
      choices: servicesOf(net, view.company).map((x) => ({ key: x.id, name: x.kind ? `${x.name}, ${x.kind}` : x.name, ...(isWhole(x) && { count: x.n }) })),
    };
  }
  const firms = new Map<Company, Ride[]>();
  if (from && to) for (const r of net.rides(from, to)) firms.set(r.line.company, [...(firms.get(r.line.company) ?? []), r]);
  return {
    title: "Train companies", any: "All companies", now: view.company, onPick: (key) => tweak({ company: key, by: "" }), unit: to ? "Trains a week" : `Places from ${from!.label}`,
    choices: to ? [...firms].map(([c, own]) => ({ key: c.id, name: c.name, count: weekly(own) })) : net.companiesFrom(from!).map(({ company, places }) => ({ key: company.id, name: company.name, count: places })),
  };
}

function Showing({ net, view, lost }: { net: Net; view: Shown; lost: Lost | undefined }) {
  const router = useRouter();
  const [menu, setMenu] = useState<MenuKind | "">("");
  const [open, setOpen] = useState("");
  const [from, to, company] = [net.spot(view.from), net.spot(view.to), net.companies.get(view.company)];
  const service = company && !from && view.line ? servicesOf(net, company.id).find((x) => x.id === view.line) : undefined;
  // For the plane beside the train.
  useEffect(() => { if (to) void flightSource.load(); }, [to]);
  const ways: Ways = useMemo(() => ({
    go: (patch) => router.push(showing({ ...view, ...patch })),
    tweak: (patch) => router.setParams(showing({ ...view, ...patch }).params),
    open, setOpen, router,
  }), [view, open]);
  const { page, sections, before, after, way } = useMemo((): Body => (lost ? nothing(net, lost, ways) : from && to ? route(net, from, to, view, ways) : from ? place(net, from, view, ways) : service ? oneService(net, service, view, ways) : wholeCompany(net, view, !!view.line, ways)), [net, view, open, lost?.id]);
  const picking = useMemo(() => (menu ? menuFor(menu, net, view, ways) : undefined), [menu, net, view]);
  const name = lost?.name ?? (from && to ? `${from.label} to ${to.label}` : from?.label ?? service?.name ?? company!.name);
  const foot = footOf(page.feeds);
  const add = !!from && !to && !lost;
  return (
    <>
      <Results name={name} hint={add ? "Add a destination" : "Change"} action={add ? "Add" : "Change"} onFind={() => router.push({ pathname: "/trains/find", params: lost ? {} : showing(view).params })}
        pills={!lost && (
          <>
            {service ? <Pill on onPress={() => setMenu("line")}>{service.name}</Pill> : from ? <Pill on={!!company} onPress={() => setMenu("company")}>{company?.name ?? "All companies"}</Pill> : <Pill on={false} onPress={() => setMenu("from")}>From anywhere</Pill>}
            <Pill on={!!view.chain} onPress={() => setMenu("chain")}>{view.chain ? shortChain(view.chain) : "Hotel program"}</Pill>
          </>
        )}
        title={page.brief} onClear={page.clear ? () => ways.tweak({ chain: "" }) : undefined} item={lost ? undefined : trainItem({ ...view, line: service ? view.line : "", back: NEXT && !!way?.back }, name, NEXT && way ? way.run : company?.name, from && (from.town.where || from.town.country))}
        scene={page.scene} curved={false} closest={9} credit="Timetables: the railways. " onCredit={() => router.push("/trains/about")} onPick={(id) => { const next = page.follow(id); if (next) ways.go(next); }}
        list={`${view.from} ${view.to} ${view.company} ${view.line} ${view.chain} ${view.by}`} sections={sections} before={<>{before}</>}
        after={<>{after}{!!foot && <Text style={[T.sub, s.foot]}>{foot}</Text>}</>} />
      <PickMenu menu={picking} onClose={() => setMenu("")} />
    </>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.panel },
  foot: { paddingHorizontal: 20, paddingTop: 14 },
  pick: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, paddingVertical: 8 },
  which: { flex: 1, textAlign: "center" },
  gap: { width: 48 },
});
