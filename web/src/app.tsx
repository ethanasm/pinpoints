import { useEffect } from "preact/hooks";
import { chainColor } from "../../shared/chains.ts";
import { About, FootNote } from "./about.tsx";
import { Finder } from "./finder.tsx";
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
        <p class="brand">Pinpoints</p>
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

export function App() {
  const { places, active, phone, finding, about } = getState();
  const name = placeOf(active)?.name;
  useEffect(() => { document.title = name ? `${name} hotels · Pinpoints` : "Pinpoints"; }, [name]);
  return (
    <>
      {places.length ? <Results /> : <Start />}
      {phone && finding && <FindScreen />}
      {about && <About />}
    </>
  );
}
