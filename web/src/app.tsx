import type { ComponentType } from "preact";
import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { About } from "./about.tsx";
import { LEAD, OVER, readExplore, writeExplore } from "./explore/view.ts";
import { Unkept } from "./saved/heart.tsx";
import { Results } from "./results.tsx";
import { Start } from "./shell/shell.tsx";
import { HotelStart } from "./start.tsx";
import { focusSoon, getState, placeOf, visit } from "./store.ts";
import type { Side } from "./url.ts";

declare const __NEXT__: boolean;
declare const __SAVED__: boolean;
declare const __ORIGINS__: [code: string, name: string][];
type Other = Exclude<Side, "hotels">;
const SIDES: Record<Other, () => Promise<ComponentType>> = {
  // Left out of the download of a site without it.
  explore: __NEXT__ ? () => import("./explore/app.tsx").then((m) => m.Explore) : () => Promise.reject(new Error("no Explore")),
  flights: () => import("./flights/app.tsx").then((m) => m.Flights),
  trains: () => import("./trains/app.tsx").then((m) => m.Trains),
  saved: __SAVED__ ? () => import("./saved/app.tsx").then((m) => m.SavedList) : () => Promise.reject(new Error("no Saved")),
};
const TITLE = { explore: "Where can you go?", flights: "Where can you fly nonstop?", trains: "Where can you go by train?", saved: "Saved shortlist" };
const CALLED = { explore: "Explore", flights: "the flights", trains: "the trains", saved: "Saved" };

/** The other sides are downloads of their own, for people who go there. */
function OtherSide({ side }: { side: Other }) {
  const [{ View, failed }, set] = useState<{ View?: ComponentType; failed?: boolean }>({});
  const load = () => {
    set({});
    SIDES[side]().then((View) => set({ View }), (error: unknown) => { console.warn(error); set({ failed: true }); });
  };
  useEffect(load, []);
  if (View) return <View />;
  // The first thing most people see, so its start screen is whole before the rest of it is here.
  const start = __NEXT__ && side === "explore" && !failed && !readExplore(location.search).from.length;
  const tries = start ? __ORIGINS__.map(([code, name]) => ({ name, go: () => { focusSoon("list"); visit(writeExplore({ ...readExplore(location.search), from: [code] })); } })) : [];
  return (
    <Start title={TITLE[side]} lead={__NEXT__ && side === "explore" ? LEAD : ""} tries={tries} over={__NEXT__ && side === "explore" ? OVER : [-98, 36]} look={{ credit: "", label: "The world" }}>
      {failed ? <div class="say" role="status"><p>We couldn't load {CALLED[side]}. Check your connection and try again.</p><button type="button" class="quiet" onClick={load}>Try again</button></div> : !tries.length && <p class="say" role="status">Loading {CALLED[side].replace("the ", "")}…</p>}
    </Start>
  );
}

export function App() {
  const { side, places, active, about, theme } = getState();
  const name = placeOf(active)?.name;
  useLayoutEffect(() => { document.documentElement.dataset["theme"] = theme; }, [theme]);
  // The other sides name their own pages.
  useEffect(() => { if (side === "hotels") document.title = name ? `${name} hotels · Pinpoints` : "Pinpoints"; }, [name, side]);
  return (
    <>
      {side !== "hotels" ? <OtherSide key={side} side={side} /> : places.length ? <Results /> : <HotelStart />}
      {about && <About />}
      {__SAVED__ && <Unkept />}
    </>
  );
}
