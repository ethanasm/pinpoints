import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { chainColor } from "../../shared/chains.ts";
import { About, FootNote } from "./about.tsx";
import { Finder } from "./finder.tsx";
import { SideSwitch } from "./switch.tsx";
import { SearchIcon } from "./icons.tsx";
import { FindScreen, Results } from "./results.tsx";
import { addPlace, FEATURED, getState, openSearch, placeOf } from "./store.ts";
import { hotels } from "./text.ts";

function Start() {
  const { phone, lost } = getState();
  // The map is next, so fetch it while the person is choosing.
  useEffect(() => {
    const id = setTimeout(() => void import("./map.ts").catch(() => {}), 1500);
    return () => clearTimeout(id);
  }, []);
  return (
    <main class="start">
      <div class="lead">
        <div class="top"><p class="brand">Pinpoints</p><SideSwitch /></div>
        <div class="ask">
          <h1>Where are you headed?</h1>
          <p>See the Marriott Bonvoy, Hilton, Hyatt, IHG, Accor, Four Seasons and Rosewood hotels there, all on one map.</p>
          {phone
            ? <button type="button" class="field where" aria-label="Search for a place" onClick={openSearch}><SearchIcon /><span class="soft">Region, island or city</span></button>
            : <Finder hint="Region, island or city" />}
          {lost && <p class="lost" role="status">That place isn't on the map any more. Try searching for it.</p>}
        </div>
      </div>
      <section class="tiles">
        <h2>A few places to start</h2>
        <div>
          {FEATURED.map((place) => (
            <button type="button" class="tile" key={place.id} onClick={() => addPlace(place.id)}>
              <span class="shot" aria-hidden="true">
                <img src={`/places/${place.id}.webp`} alt="" width="652" height="404" />
                {place.dots.map(([left, top, chain]) => <i key={`${left},${top}`} style={{ left: `${left}%`, top: `${top}%`, background: chainColor(chain) }} />)}
              </span>
              <span class="under"><b>{place.name}</b><span>{hotels(place.count)}</span></span>
            </button>
          ))}
        </div>
      </section>
      <div class="end"><FootNote /><p>Maps <a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></p></div>
    </main>
  );
}

const SIDES: Record<"flights" | "trains", () => Promise<ComponentType>> = {
  flights: () => import("./flights/app.tsx").then((m) => m.Flights),
  trains: () => import("./trains/app.tsx").then((m) => m.Trains),
};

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
    <main class="start wait">
      <div class="lead"><div class="top"><p class="brand">Pinpoints</p><SideSwitch /></div>
        {failed ? <div class="say" role="status"><p>We couldn't load the {side}. Check your connection and try again.</p><button type="button" class="solid" onClick={load}>Try again</button></div> : <p class="say" role="status">Loading {side}…</p>}
      </div>
    </main>
  );
}

export function App() {
  const { side, places, active, phone, finding, about } = getState();
  const name = placeOf(active)?.name;
  // The other sides name their own pages.
  useEffect(() => { if (side === "hotels") document.title = name ? `${name} hotels · Pinpoints` : "Pinpoints"; }, [name, side]);
  if (side !== "hotels") return <><OtherSide key={side} side={side} />{about && <About />}</>;
  return (
    <>
      {places.length ? <Results /> : <Start />}
      {phone && finding && <FindScreen />}
      {about && <About />}
    </>
  );
}
