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
        "circle-opacity": ["case", [">", ["get", "n"], 9], 0.78, 0.95],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, ["step", ["get", "n"], 0.7, 3, 0.9, 10, 1.3, 40, 1.9], 4, ["step", ["get", "n"], 1.4, 3, 1.9, 10, 2.8, 40, 4]],
      },
    }],
  };
}
