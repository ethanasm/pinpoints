import type { ComponentType } from "preact";
import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { About } from "./about.tsx";
import { Results } from "./results.tsx";
import { Start } from "./shell/shell.tsx";
import { HotelStart } from "./start.tsx";
import { getState, placeOf } from "./store.ts";

const SIDES: Record<"flights" | "trains", () => Promise<ComponentType>> = {
  flights: () => import("./flights/app.tsx").then((m) => m.Flights),
  trains: () => import("./trains/app.tsx").then((m) => m.Trains),
};
const TITLE = { flights: "Where can you fly nonstop?", trains: "Where can you go by train?" };

/** The Flights and Trains sides are downloads of their own, for people who go there. */
function OtherSide({ side }: { side: "flights" | "trains" }) {
  const [{ View, failed }, set] = useState<{ View?: ComponentType; failed?: boolean }>({});
  const load = () => {
    set({});
    SIDES[side]().then((View) => set({ View }), (error: unknown) => { console.warn(error); set({ failed: true }); });
  };
  useEffect(load, []);
  if (View) return <View />;
  return (
    <Start title={TITLE[side]} lead="" tries={[]} over={[-98, 36]} look={{ credit: "", label: "The world" }}>
      {failed ? <div class="say" role="status"><p>We couldn't load the {side}. Check your connection and try again.</p><button type="button" class="quiet" onClick={load}>Try again</button></div> : <p class="say" role="status">Loading {side}…</p>}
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
    </>
  );
}
