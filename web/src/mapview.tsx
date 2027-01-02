// Keeps the pins in step with the page.
import { useLayoutEffect, useRef } from "preact/hooks";
import type { Hotel } from "./data.ts";
import type { Pins } from "./map.ts";
import type { Stage } from "./stage/stage.ts";
import { useOnStage } from "./stage/view.tsx";
import { putOut } from "./start.tsx";
import { cameNear, followMap, getState, openGroup, openHotel, placeHotels, placeOf, selected, shownHotels } from "./store.ts";

let handle: Pins | null = null;
/** Marks a hotel's pin while its row is pointed at. Not state: nothing else on the page changes. */
export const hoverPin = (hotel: Hotel | undefined) => handle?.hover(hotel);
/** And the row, while its pin is. */
function hoverRow(hotel: Hotel | undefined): void {
  document.querySelector(".row.hot")?.classList.remove("hot");
  if (hotel) document.querySelector(`[data-hotel="${CSS.escape(hotel.id)}"]`)?.classList.add("hot");
}

/** Set by a tap on a pin, so that choosing a hotel on the map doesn't also zoom the map. */
let fromMap = false;
/** Where the map stands before anything has moved it. */
const FIRST = 1.5;

export function useHotelPins(): void {
  /** What the pins were last told. */
  const last = useRef<{ place: string; far: boolean; shown: Hotel[]; hotel: Hotel | undefined; group: Hotel[] | null } | null>(null);
  /** Nothing has been shown yet, so there is nothing to fly from. */
  const jump = useRef(false);
  const map = useRef<Stage["map"]>(null);
  const tell = (pins: Pins) => {
    const { active, followed, far, group } = getState();
    const [whole, shown, hotel] = [placeHotels(), shownHotels(), selected()];
    const paused = far && (followed || active.startsWith("@"));
    const visible = paused ? (hotel ? [hotel] : []) : shown;
    const was = last.current;
    if (was?.shown !== visible && (!paused || !was?.far || was.hotel !== hotel)) pins.setHotels(visible);
    // The hotels of a new place are still on their way.
    if (!Array.isArray(whole)) { last.current = { place: "", far: false, shown: visible, hotel: undefined, group: null }; return; }
    const how = { jump: jump.current };
    const goes = !followed && (was?.place !== active || (was.far && !far));
    const { box, ring } = placeOf(active) ?? {};
    // Only a searched area is shown to its edges, and then listed again for the map it got. An airport's hotels stay as they were counted.
    pins.around?.(!followed && ring?.code ? ring : undefined);
    if (goes) pins.show(ring && whole.length ? whole : (box ?? whole), how);
    // The start screen's lights go once the map is there, however far out that is.
    if (goes) { if (map.current?.isMoving()) void map.current.once("moveend", putOut); else putOut(); }
    if (goes ? hotel || group : was?.hotel !== hotel || was?.group !== group) pins.select(hotel, group, !fromMap, how);
    else if (goes) pins.select(undefined, null, false);
    fromMap = false;
    jump.current = false;
    last.current = { place: active, far, shown: visible, hotel, group };
  };
  const pins = useOnStage(() => import("./map.ts").then(({ createPins }) => (stage) => {
    map.current = stage.map;
    jump.current = stage.map.getZoom() === FIRST;
    const own = createPins(stage, {
      pick: (h) => { fromMap = h.id !== getState().hotel; openHotel(h); },
      group: openGroup,
      hover: hoverRow,
      moved: (box) => { if (getState().side === "hotels") followMap(box); },
      // Told to the pins first, so that they don't take it for a place to show.
      near: () => { if (last.current) last.current.far = false; cameNear(); },
    });
    return { ...own, destroy() { if (handle?.show === own.show) handle = null; own.destroy(); } };
  }), (made) => { handle = made; last.current = null; tell(made); });
  useLayoutEffect(() => { if (pins.current) tell(pins.current); });
}
