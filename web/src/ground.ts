// The ground both maps stand on: MapLibre, OpenFreeMap's tiles, and what to do when those don't come.
import { Map as GlMap, NavigationControl, setWorkerUrl, type StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { BLANK, recolor, STYLE_URL } from "./basemap.ts";

setWorkerUrl(workerUrl);

export const MAX_ZOOM = 18;
const STYLE_WAIT = 10_000;
const TILE_WAIT = 15_000;

export interface Ground {
  map: GlMap;
  retry(): void;
  destroy(): void;
}

/** `credit` is for the data on top. A phone has little room for it here, and has it under About. `problem` is told when the background fails or arrives. */
export function openGround(container: HTMLElement, phone: boolean, credit: { wide: string; narrow?: string }, problem: (problem: "" | "tiles") => void): Ground {
  const map = new GlMap({
    container,
    style: BLANK,
    center: [0, 25],
    zoom: 1,
    maxZoom: MAX_ZOOM,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: phone ? { compact: true, ...(credit.narrow && { customAttribution: credit.narrow }) } : { compact: false, customAttribution: credit.wide },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");

  let tileSeen = false;
  let timer = 0;
  let gone = false;
  const tilesFailed = () => {
    if (!gone && !tileSeen) problem("tiles");
  };
  async function load(): Promise<void> {
    tileSeen = false;
    clearTimeout(timer);
    try {
      const response = await fetch(STYLE_URL, { signal: AbortSignal.timeout(STYLE_WAIT) });
      if (!response.ok) throw new Error(String(response.status));
      const style = recolor((await response.json()) as StyleSpecification);
      if (gone) return;
      map.setStyle(style, { diff: false });
      timer = window.setTimeout(tilesFailed, TILE_WAIT);
    } catch {
      tilesFailed();
    }
  }
  map.on("error", (event) => {
    // Every failed tile lands here. One is no reason to say anything once others have arrived.
    if ("sourceId" in event) tilesFailed();
    else console.warn(event.error);
  });
  map.on("sourcedata", (event) => {
    // Routes are drawn from a source too, but not one that has to be fetched.
    if (tileSeen || !event.tile || event.tile.state !== "loaded" || event.source?.type === "geojson") return;
    tileSeen = true;
    clearTimeout(timer);
    problem("");
  });
  void load();
  return {
    map,
    retry: () => void load(),
    destroy() {
      gone = true;
      clearTimeout(timer);
      map.remove();
    },
  };
}
