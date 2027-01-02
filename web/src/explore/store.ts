// Explore's state. The flights are the Flights side's own, and this adds flight times, alliances and typical weather.
import { Climate, type ClimateFile, type ClimateIndex } from "../../../shared/climate.ts";
import type { FiltersFile, RoutesFile } from "../../../shared/packed.ts";
import { Extra } from "../flights/explore.ts";
import { Net } from "../flights/net.ts";
import { buildFlightIndex, searchFlights, spotHit, type FlightIndex } from "../flights/search.ts";
import { getFlights, loadFlights } from "../flights/store.ts";
import { START as NO_FLIGHTS } from "../flights/view.ts";
import { answer, type Found } from "../shell/finds.ts";
import { focusSoon, getState, redraw, shutSearch, visit, whenAddress } from "../store.ts";
import { sideOf } from "../url.ts";
import { makeAccess, type Answer } from "./access.ts";
import { freeView, settled, spotsOf, type Know, type Unit } from "./page.ts";
import { overlap } from "../flights/net.ts";
import { forgetLeft, keepLeft, readLeft } from "./left.ts";
import type { View as Camera } from "../stage/camera.ts";
import { withStage } from "../stage/view.tsx";
import { EXAMPLES, MOST_PLACES, readExplore, START, writeExplore, type View } from "./view.ts";

declare const __FLIGHTS__: string;
declare const __PAID__: boolean;

export interface ExploreState {
  view: View;
  /** "all" is the phone's list of the filters, which leads to each of them. */
  menu: "" | "all" | "time" | "chain" | "month" | "more";
  /** The place that was open last, which the list and the map keep marked until something else is asked. */
  last: string;
  /** The map shows every route while a place is open, and not only the one there. */
  whole: boolean;
  /** How often someone went back to what is free. Each time the list, by then a longer one, starts from the top. */
  resets: number;
  unit: Unit;
  /** What only the filters and the details need. Each is missing until it has come or failed. */
  more: { extra?: Extra; climate?: Climate };
  /** They are being asked for once more. */
  again: boolean;
}

const here = () => sideOf(location.search) === "explore";
/** How it was left to pay, when it is opened again after that, until something else is asked. */
let came = here() ? readLeft(location.search) : null;
let state: ExploreState = { view: here() ? readExplore(location.search) : START, menu: "", last: came?.last ?? "", whole: false, resets: 0, unit: /-(US|LR|KY|BS|BZ|PW|FM|MH)\b/i.test(navigator.language) ? "F" : "C", more: {}, again: false };
export const getExplore = () => state;
export const asLeft = () => came;
export const letGo = () => { came = null; forgetLeft(); };
/** Off to the account page, where Pro is sold. Everything is found again on coming back. */
export function leaveToPay(href: string, top: number): void {
  let at: Camera | undefined;
  withStage(({ map }) => {
    const { lng, lat } = map.getCenter();
    at = { center: [lng, lat], zoom: map.getZoom() };
  })();
  keepLeft({ at: location.search, top, sheet: getState().sheet, last: state.last, ...(at && { map: at }) });
  location.assign(href);
}
export function setExplore(patch: Partial<ExploreState>): void {
  state = { ...state, ...patch };
  redraw();
}

/** The server marks the page of someone without Pro, and of someone signed in whose subscription couldn't be checked. */
const marks = document.documentElement.dataset;
const access = makeAccess({ pro: marks["free"] === undefined, sure: marks["unchecked"] === undefined ? "yes" : "no" }, {
  async ask(signal) {
    const limit = new AbortController();
    const end = () => limit.abort();
    const timer = setTimeout(end, 10_000);
    signal.addEventListener("abort", end);
    try {
      const response = await fetch("/api/account", { cache: "no-store", signal: limit.signal });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`${response.status} for the account`);
      return (await response.json()) as Answer;
    } finally {
      clearTimeout(timer);
    }
  },
  now: Date.now,
  later: (work, wait) => { const timer = setTimeout(work, wait); return () => clearTimeout(timer); },
  changed: redraw,
  other: () => location.replace("/?explore"),
});
export const pro = access.now;
export const checkAccess = () => void access.check();
/** Whether Pro can be offered, by a fresh answer when that isn't known just now. */
export async function canOffer(): Promise<boolean> {
  if (access.now().sure !== "yes") await access.check();
  const { pro, sure } = access.now();
  return !pro && sure === "yes";
}
/** Keeps that right for as long as Explore is on show. What it returns ends it. */
export function watchAccess(): () => void {
  if (!__PAID__) return () => {};
  let away = false;
  const leave = () => { away = true; };
  const back = () => { if (away && document.visibilityState === "visible") { away = false; void access.check(); } };
  const see = () => (document.visibilityState === "visible" ? back() : leave());
  const shown = (event: PageTransitionEvent) => { if (event.persisted) { away = true; back(); } };
  const online = () => { if (access.now().sure === "no") void access.check(); };
  const heard: [EventTarget, string, (event: never) => void][] = [[document, "visibilitychange", see], [window, "blur", leave], [window, "focus", back], [window, "pageshow", shown], [window, "online", online]];
  for (const [on, name, work] of heard) on.addEventListener(name, work as EventListener);
  // After the page is drawn: it is drawn again at once when this asks, and not twice at a time.
  const soon = setTimeout(() => void access.check());
  return () => { clearTimeout(soon); for (const [on, name, work] of heard) on.removeEventListener(name, work as EventListener); access.stop(); };
}

async function get<T>(path: string): Promise<T> {
  // What only filters need must not hold up the rest for long.
  const response = await fetch(path, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`${response.status} for ${path}`);
  return (await response.json()) as T;
}
/** Each is null by itself when it doesn't come, and then its filters aren't offered. */
const orNull = <T>(file: Promise<T>) => file.catch((error: unknown) => { console.warn(error); return null; });

const join = (patch: Partial<ExploreState["more"]>) => setExplore({ more: { ...state.more, ...patch } });
/** One that was there isn't lost to a try that fails. */
const loadTimes = () => Promise.all([orNull(get<RoutesFile>(`${__FLIGHTS__}/routes.json`)), orNull(get<FiltersFile>(`${__FLIGHTS__}/filters.json`))]).then(([routes, filters]) => {
  if (!state.more.extra?.times) join({ extra: new Extra(routes ?? { codes: [], airlines: [], routes: [] }, routes && filters) });
});
const loadClimate = () => orNull(get<ClimateIndex>("/data/climate.json").then(({ path }) => get<ClimateFile>(path))).then((file) => {
  if (!state.more.climate?.there) join({ climate: new Climate(file) });
});
let weather = false;
/** Only once Explore is on show. Flights has the times from here too, and nothing of the weather. */
export function needClimate(): void {
  if (weather) return;
  weather = true;
  void loadClimate();
}

/** Everything that didn't come. What is on show stays until it has. */
export function retry(): void {
  if (!(getFlights().net instanceof Net)) loadFlights();
  const { extra, climate } = state.more;
  // The first ones may still be on their way.
  if (state.again || !extra || !climate || (extra.times && climate.there)) return;
  setExplore({ again: true });
  void Promise.all([loadTimes(), loadClimate()]).then(() => setExplore({ again: false }));
}
/** Puts the address right once the airports are known: one that isn't there, or is part of the other, is no second place. */
export function settle(net: Net): void {
  const view = settled(net, state.view);
  if (view === state.view || !here()) return;
  history.replaceState(history.state, "", writeExplore(view));
  setExplore({ view });
}

/** Until the files for the filters are there. */
const NOTHING = { extra: new Extra({ codes: [], airlines: [], routes: [] }, null), climate: new Climate(null) };
/** Whether what is asked can't be told without those files. The rest of the list doesn't wait for them. */
const waits = ({ most, alliance, month }: View) => ((!!most || !!alliance) && !state.more.extra) || (!!month && !state.more.climate);

let index: { net: Net; list: FlightIndex } | undefined;
/** Everything it needs, or how far along that is. */
export function known(): Know | "loading" | "failed" {
  const { net } = getFlights();
  return !(net instanceof Net) ? net : waits(state.view) ? "loading" : { net, ...NOTHING, ...state.more, timing: !state.more.extra };
}

function find(net: Net, query: string): Found[] {
  if (index?.net !== net) index = { net, list: buildFlightIndex(net) };
  const { adding } = getState();
  const hits = query.trim() ? searchFlights(net, index.list, query, NO_FLIGHTS, 20).filter((h) => h.kind === "airport") : EXAMPLES.flatMap((code) => net.spot(code) ?? []).map((spot) => spotHit(net, spot, ""));
  const beside = adding ? spotsOf(net, state.view) : [];
  return hits.map((h): Found => {
    // JFK is already there with New York, and says so.
    const has = beside.find((spot) => overlap(spot, net.spot(h.go.from)!));
    return { kind: "airport", title: h.title, sub: has && has.code !== h.go.from ? `${h.sub ? `${h.sub}. ` : ""}${has.airports.length > 1 ? "Part of" : "Includes"} ${has.label}` : h.sub, right: has ? "Added" : h.right, go: has ? () => { focusSoon(state.view.to ? "card" : "list"); shutSearch(); } : () => setFrom(h.go.from, adding) };
  });
}

/** What the map and the list keep in sight when the address changes. */
function kept(view: View): Pick<ExploreState, "last" | "whole"> {
  const { view: was, last, whole } = state;
  if (view.to) return { last: "", whole: whole && view.to === was.to };
  return { last: whole || view.from.join() !== was.from.join() ? "" : was.to || last, whole: false };
}
whenAddress("explore", () => { const view = readExplore(location.search); if (writeExplore(view) !== writeExplore(state.view)) letGo(); state = { ...state, menu: "", ...kept(view), view }; });
answer("explore", { status: () => { const { net } = getFlights(); return net instanceof Net ? "ready" : net; }, retry, find: (query) => { const { net } = getFlights(); return net instanceof Net ? find(net, query) : []; } });
void loadTimes();
if (here()) needClimate();

/** A step that Back undoes. */
export function go(patch: Partial<View>): void {
  const view = { ...state.view, ...patch };
  if (here() && writeExplore(view) === writeExplore(state.view)) return setExplore({ menu: "" });
  focusSoon(view.to ? "card" : "list");
  visit(writeExplore(view));
}
/** A change of a filter, which Back doesn't step through. A place that is open shuts, since it may no longer fit. */
export function tweak(patch: Partial<View>): void {
  const view = { ...state.view, to: "", ...patch };
  history.replaceState(null, "", writeExplore(view));
  letGo();
  // From one place to the next the map goes on showing as much as it did.
  setExplore({ view, ...(view.to ? { last: "" } : kept(view)) });
}
/** The filters stay. One who leaves from somewhere else still wants the same. */
function setFrom(code: string, beside: boolean): void {
  const { from } = state.view;
  go({ to: "", from: beside ? [...from, code].slice(-MOST_PLACES) : [code, ...from.slice(1).filter((c) => c !== code)] });
}
export const goStart = () => go(START);
export function goFree(): void {
  state = { ...state, resets: state.resets + 1 };
  go(freeView(state.view));
}
