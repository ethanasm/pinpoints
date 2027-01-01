// The map to every edge of the window and what floats over it, and the globe on a start screen. The front page for people who
// haven't signed in stands in it too, so nothing here may need the hotels or the search.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { GROUND, NIGHT } from "../../../shared/look.ts";
import type { Ground } from "../basemap.ts";
import type { Cover } from "../stage/camera.ts";
import { StageView, withStage } from "../stage/view.tsx";
import { getState } from "../store.ts";
import { navHeight, startGlobe, widths, type Size } from "./layout.ts";

function measure(): Size {
  const style = getComputedStyle(document.documentElement);
  const safe = (edge: string) => parseFloat(style.getPropertyValue(`--safe-${edge}`)) || 0;
  return { width: window.innerWidth, height: window.innerHeight, safe: { top: safe("top"), right: safe("right"), bottom: safe("bottom"), left: safe("left") } };
}
/** The window's size, drawn again when it changes. */
export function useSize(): Size {
  const [size, setSize] = useState(measure);
  useLayoutEffect(() => {
    const again = () => setSize(measure());
    again();
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);
  return size;
}

/** What the map is for: its colours, the credit for what is drawn on it, and its name. */
export interface MapLook { ground: Ground; credit: string; label: string }

export const px = (vars: Record<string, number>) => Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, `${Math.round(value)}px`]));

export function Frame({ size, cover, look, start, clear = {}, children }: { size: Size; cover: Cover; look: MapLook; start: boolean; clear?: Partial<Cover>; children: ComponentChildren }) {
  const { phone } = getState();
  const { panel, card } = widths(size);
  // The browser's own bars, in the colour of what is under them.
  useLayoutEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute("content", start || look.ground === "night" ? NIGHT.ground : GROUND[look.ground].water); }, [start, look.ground]);
  return (
    <div class={`shell ${phone ? "phone" : "wide"}${start ? " starting" : ""}`} data-ground={look.ground}
      style={px({ "--panel-w": panel, "--card-w": card, "--nav": navHeight(size), "--cover-l": start ? 0 : cover.left, "--cover-r": start ? size.safe.right : cover.right, "--cover-b": start ? (phone ? navHeight(size) : 0) : cover.bottom })}>
      <StageView {...look} cover={{ top: cover.top + (clear.top ?? 0), right: cover.right + (clear.right ?? 0), bottom: cover.bottom + (clear.bottom ?? 0), left: cover.left + (clear.left ?? 0) }} quiet={start} />
      {children}
    </div>
  );
}

/** The credits of the map itself, for under a phone's start screen. The map has no room for them there. */
export const MapCredit = () => <p>Maps <a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></p>;

/** The globe of a start screen, at night. `over` is the point it is seen from above. */
export function Globe({ over: [lon, lat], spin = false, look, words, children }: {
  over: [lon: number, lat: number]; spin?: boolean; look: Omit<MapLook, "ground">;
  /** How far down a phone what stands on it reaches, when that isn't the start screen's own words. */
  words?: number;
  children: ComponentChildren;
}) {
  const { phone } = getState();
  const size = useSize();
  const { cover, radius } = startGlobe(size, phone, words);
  const first = useRef(true);
  // style.css keeps the pointer off it. A turn of the wheel or a drag that began on the map before would go on here, and so would its keys.
  useEffect(() => withStage(({ map }) => {
    const ways = [map.scrollZoom, map.dragPan, map.doubleClickZoom, map.boxZoom, map.touchZoomRotate, map.keyboard];
    for (const way of ways) way.disable();
    return () => { for (const way of ways) way.enable(); };
  }), []);
  // A phone sees only the top of the globe.
  useEffect(() => withStage((stage) => { stage.globe(lon, lat - (phone ? 24 : 0), radius, { spin, jump: first.current && stage.map.getZoom() === 1.5 }); first.current = false; return stage.halt; }), [lon, lat, phone, words, size.width, size.height]);
  return (
    <Frame size={size} cover={cover} look={{ ...look, ground: "night" }} start>
      <div class="halo" aria-hidden="true" style={{ "--r": `${Math.round(radius)}px`, "--x": `${Math.round((size.width + cover.left) / 2)}px`, "--y": `${Math.round((size.height + cover.top) / 2)}px` }} />
      {children}
    </Frame>
  );
}
