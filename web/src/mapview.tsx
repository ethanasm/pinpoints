import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import type { Hotel } from "./data.ts";
import type { MapHandle } from "./map.ts";
import { getState, openGroup, openHotel, set } from "./store.ts";

let handle: MapHandle | null = null;
/** Marks a hotel's pin while the list row is hovered. Not state: nothing else on the page changes. */
export const hoverPin = (hotel: Hotel | undefined) => handle?.hover(hotel);

/** Set by a tap on a pin, so that choosing a hotel on the map doesn't also move the map. */
let fromMap = false;

export function MapView({ place, name, whole, shown, hotel, group }: { place: string; name: string; whole: Hotel[]; shown: Hotel[]; hotel: Hotel | undefined; group: Hotel[] | null }) {
  const box = useRef<HTMLDivElement>(null);
  const now = useRef({ whole, shown, hotel, group });
  now.current = { whole, shown, hotel, group };
  const { mapProblem, phone } = getState();

  const open = () => {
    let gone = false;
    import("./map.ts").then(
      ({ createMap }) => {
        if (gone || !box.current) return;
        handle = createMap(box.current, () => getState().phone, {
          pick: (h) => { fromMap = h.id !== getState().hotel; openHotel(h); },
          group: openGroup,
          problem: (mapProblem) => set({ mapProblem }),
        });
        const { whole, shown, hotel, group } = now.current;
        handle.setHotels(shown);
        handle.fit(whole);
        handle.select(hotel, group, true);
        if (getState().mapProblem === "map") set({ mapProblem: "" });
      },
      // No WebGL, or the file didn't arrive. The list carries on without it.
    ).catch((error: unknown) => {
      console.warn(error);
      if (!gone) set({ mapProblem: "map" });
    });
    return () => {
      gone = true;
      handle?.destroy();
      handle = null;
    };
  };
  useEffect(open, []);

  useLayoutEffect(() => handle?.setHotels(shown), [shown]);
  // A new place, or its hotels arriving. Filters leave the map where the person put it.
  useLayoutEffect(() => handle?.fit(whole), [place, whole]);
  useLayoutEffect(() => {
    handle?.select(hotel, group, !fromMap);
    fromMap = false;
  }, [hotel, group, shown, whole]);

  return (
    <section class="map" aria-label={`Map of hotels in ${name}`}>
      <div class="ground" ref={box} />
      {mapProblem && (
        <div class="trouble" role="status">
          <p><b>{mapProblem === "tiles" ? "The map background isn't loading." : "The map isn't loading."}</b> {phone ? "The list still works." : "The list on the left still works."}</p>
          <button type="button" class="quiet" onClick={() => { set({ mapProblem: "" }); if (handle) handle.retry(); else open(); }}>Try again</button>
        </div>
      )}
    </section>
  );
}
