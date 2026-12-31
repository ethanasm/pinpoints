// What only the Trains side draws on the map: the network on its start screen, and one way in coral, with a train on it. Loaded after the page.
import { Marker, type GeoJSONSource } from "maplibre-gl";
import { MARKS } from "../../../shared/look.ts";
import type { Tracks } from "../side/tracks.ts";
import type { Overlay, Stage } from "../stage/stage.ts";

type Point = [lon: number, lat: number];
const ROUND = { "line-cap": "round", "line-join": "round" } as const;
const feature = (coordinates: Point[][]) => ({ type: "Feature" as const, properties: {}, geometry: { type: "MultiLineString" as const, coordinates } });

/** Every railway with long-distance trains, for the globe. */
export const network = (tracks: Tracks): Overlay => ({
  sources: { network: { type: "geojson", data: feature(tracks.lines) } },
  namesFrom: 4,
  layers: [{ id: "network", type: "line", source: "network", layout: ROUND, paint: { "line-color": MARKS.rail.night, "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.6, 3, 1.1, 6, 2.2] } }],
});

const TRAIN = '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2.5" width="12" height="12" rx="3"/><path d="M4 8.5h12M7 11.6v.1M13 11.6v.1M6.5 14.5l-2 3.2M13.5 14.5l2 3.2"/></svg>';

export interface Way {
  /** `at` is where the train is, if there is one. */
  draw(lines: Point[][], at?: Point): void;
  destroy(): void;
}

export function createWay({ map, lay }: Stage): Way {
  let lines: Point[][] = [];
  let train: Marker | undefined;
  /** Over the lines and under the dots, which side/lines.ts lays. */
  const order = () => { if (map.getLayer("dots") && map.getLayer("way")) map.moveLayer("way", "dots"); };
  const feed = () => { void map.getSource<GeoJSONSource>("way")?.setData(feature(lines)); };
  const takeOff = lay({
    sources: { way: { type: "geojson", data: feature([]) } },
    layers: [{ id: "way", type: "line", source: "way", layout: ROUND, paint: { "line-color": MARKS.rail.ridden, "line-width": ["interpolate", ["linear"], ["zoom"], 3, 3, 7, 4.5] } }],
    // The background's own names of the same towns would show through.
    namesFrom: 8.5,
  }, () => { feed(); order(); });
  return {
    draw(next, at) {
      if (next !== lines) { lines = next; feed(); }
      if (!at) { train?.remove(); train = undefined; return; }
      if (train) { train.setLngLat(at); return; }
      const element = document.createElement("div");
      element.className = "train";
      element.setAttribute("aria-hidden", "true");
      element.innerHTML = TRAIN;
      train = new Marker({ element }).setLngLat(at).addTo(map);
    },
    destroy() { train?.remove(); takeOff(); },
  };
}
