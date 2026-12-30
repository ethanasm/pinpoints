import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { getState } from "../store.ts";
import type { FlightMap, Scene } from "./map.ts";
import { getFlights, setFlights } from "./store.ts";

let handle: FlightMap | null = null;
/** Marks a place's routes while its row is hovered. Not state: nothing else on the page changes. */
export const hoverSpot = (code: string) => handle?.hover(code);

export function MapView({ scene, name, onPick }: { scene: Scene; name: string; onPick: (code: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const now = useRef({ scene, onPick });
  now.current = { scene, onPick };
  const { mapProblem } = getFlights();
  const { phone } = getState();
  const open = () => {
    let gone = false;
    import("./map.ts").then(({ createFlightMap }) => {
      if (gone || !box.current) return;
      handle = createFlightMap(box.current, () => getState().phone, { pick: (code) => now.current.onPick(code), problem: (mapProblem) => setFlights({ mapProblem }) });
      handle.draw(now.current.scene);
      if (getFlights().mapProblem === "map") setFlights({ mapProblem: "" });
    }).catch((error: unknown) => {
      // No WebGL, or the file didn't arrive. The list carries on without it.
      console.warn(error);
      if (!gone) setFlights({ mapProblem: "map" });
    });
    return () => {
      gone = true;
      handle?.destroy();
      handle = null;
    };
  };
  useEffect(open, []);
  useLayoutEffect(() => handle?.draw(scene), [scene]);
  return (
    <section class="map" aria-label={`Map of ${name}`}>
      <div class="ground" ref={box} />
      {mapProblem && (
        <div class="trouble" role="status">
          <p><b>{mapProblem === "tiles" ? "The map background isn't loading." : "The map isn't loading."}</b> {phone ? "The list still works." : "The list on the left still works."}</p>
          <button type="button" class="quiet" onClick={() => { setFlights({ mapProblem: "" }); if (handle) handle.retry(); else open(); }}>Try again</button>
        </div>
      )}
    </section>
  );
}
