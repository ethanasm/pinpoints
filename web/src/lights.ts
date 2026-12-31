// The hotels of the world as lights, for the globe on the start screen.
import { MARKS } from "../../shared/look.ts";
import type { Overlay } from "./stage/stage.ts";

/** `list` is from tools/site/lights.ts. */
export function overlay(list: number[]): Overlay {
  const features = [];
  for (let i = 0; i < list.length; i += 3) features.push({ type: "Feature" as const, properties: { n: list[i + 2]! }, geometry: { type: "Point" as const, coordinates: [list[i]! / 10, list[i + 1]! / 10] } });
  return {
    sources: { lights: { type: "geojson", data: { type: "FeatureCollection", features } } },
    // Names would only be in the way of the lights.
    namesFrom: 4,
    layers: [{
      id: "lights", type: "circle", source: "lights",
      paint: {
        "circle-color": ["case", [">", ["get", "n"], 9], MARKS.lights.many, MARKS.lights.few],
        // They go out on the way down to a place, where its pins take over.
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 3.5, ["case", [">", ["get", "n"], 9], 0.95, 0.72], 5.5, 0],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, ["step", ["get", "n"], 0.6, 3, 0.8, 10, 1.15, 40, 1.8], 4, ["step", ["get", "n"], 1.5, 3, 2, 10, 2.8, 40, 4.2]],
      },
    }],
  };
}
