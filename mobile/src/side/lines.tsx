// The live map of routes for Flights and Trains: lines, dots and names, all drawn by MapLibre.
import { Camera, GeoJSONSource, Layer, Map as GlMap, type CameraRef, type PressEventWithFeatures, type StyleSpecification } from "@maplibre/maplibre-react-native";
import type { Feature, FeatureCollection, Point } from "geojson";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, type NativeSyntheticEvent } from "react-native";
import { arc } from "../../../web/src/side/arcs.ts";
import { distance } from "../../../web/src/side/globe.ts";
import type { Dot, Place, Scene } from "../../../web/src/side/scene.ts";
import { useMapStyle } from "../map.tsx";
import { C } from "../theme.ts";
import { frame } from "./frame.ts";

const MAX_ZOOM = 12;
/** A tap this near a dot, in points, is on it. */
const REACH = 22;
const HITBOX = { top: REACH, right: REACH, bottom: REACH, left: REACH };

/** The background's own names would fight with these, so they wait until the map is near. */
const quiet = (style: StyleSpecification): StyleSpecification => ({ ...style, layers: style.layers.map((layer) => (layer.type === "symbol" ? { ...layer, minzoom: Math.max(4, layer.minzoom ?? 0) } : layer)) });

const linesOf = ({ routes }: Scene, curved: boolean): FeatureCollection => ({
  type: "FeatureCollection",
  features: routes.map(([a, b]) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: curved ? arc(a, b) : [[a.lon, a.lat], [b.lon, b.lat]] } })),
});

function dotsOf({ dots }: Scene): FeatureCollection {
  /** A city's airports share one name when the search is for all of them. */
  const shared = (place: Place) => dots.filter((d) => d.main && d.place.city === place.city).length > 1;
  const named = new Set<string>();
  // The ones that matter most first, since each city is named once.
  const sorted = [...dots].sort((a, b) => Number(!!b.main) - Number(!!a.main) || b.weight - a.weight);
  const feature = ({ place, weight, main, note, color }: Dot): Feature => {
    const again = named.has(place.city);
    named.add(place.city);
    const name = again ? "" : [main && shared(place) ? place.city : place.label, note].filter(Boolean).join(" ");
    return { type: "Feature", properties: { id: place.id, weight, main: !!main, color: color ?? "", name }, geometry: { type: "Point", coordinates: [place.lon, place.lat] } };
  };
  return { type: "FeatureCollection", features: sorted.map(feature) };
}

interface Props {
  scene: Scene;
  /** Whether the lines curve over the globe, and how near to look when there is little to show. */
  curved: boolean;
  closest: number;
  /** How much of the map is covered from above and below. */
  top: number;
  bottom: number;
  onPick: (id: string) => void;
}

export function LineMap({ scene, curved, closest, top, bottom, onPick }: Props) {
  const base = useMapStyle();
  const style = useMemo(() => quiet(base), [base]);
  const camera = useRef<CameraRef>(null);
  const { width, height } = useWindowDimensions();
  const [lines, dots] = useMemo(() => [linesOf(scene, curved), dotsOf(scene)], [scene]);
  const padding = { top: top + 16, bottom: bottom + 36, left: 34, right: 34 };
  const look = () => frame(scene, width - 68, Math.max(120, height - padding.top - padding.bottom), { curved, closest });
  const [initial] = useState(() => { const at = look(); return at ? { ...at, padding } : undefined; });

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const at = look();
    if (at) camera.current?.easeTo({ ...at, padding, duration: 500 });
    // Only when it shows something else, not when the list is dragged.
  }, [scene.key]);

  const press = ({ nativeEvent: { features, lngLat } }: NativeSyntheticEvent<PressEventWithFeatures>) => {
    const at = { lon: lngLat[0], lat: lngLat[1] };
    const off = (f: Feature) => { const [lon, lat] = (f.geometry as Point).coordinates as [number, number]; return distance(at, { lat, lon }); };
    const nearest = features.filter((f) => f.geometry.type === "Point").sort((a, b) => off(a) - off(b))[0];
    if (nearest) onPick(String(nearest.properties?.["id"]));
  };

  const many = scene.routes.length > 300;
  const named = (main: boolean) => ({
    id: main ? "name-main" : "name", type: "symbol" as const, filter: ["==", ["get", "main"], main] as ["==", ["get", string], boolean],
    layout: {
      "text-field": ["get", "name"] as ["get", string], "text-font": [main ? "Noto Sans Bold" : "Noto Sans Regular"], "text-size": main ? 14 : 12.5,
      "text-variable-anchor": ["left" as const, "right" as const, "bottom" as const, "top" as const], "text-radial-offset": 0.8, "text-justify": "auto" as const,
      "symbol-sort-key": ["-", ["get", "weight"]] as ["-", ["get", string]],
    },
    paint: { "text-color": C.ink, "text-halo-color": C.white, "text-halo-width": 1.8 },
  });
  return (
    <GlMap style={StyleSheet.absoluteFill} mapStyle={style} touchRotate={false} touchPitch={false} compass={false} logo={false} attribution={false}>
      <Camera ref={camera} maxZoom={MAX_ZOOM} initialViewState={initial} />
      <GeoJSONSource id="routes" data={lines}>
        <Layer id="routes" type="line" layout={{ "line-cap": "round", "line-join": "round" }} paint={{
          "line-color": C.teal, "line-opacity": scene.bold ? 1 : scene.lines ? 0.75 : many ? 0.28 : 0.42,
          "line-width": scene.bold ? 3 : scene.lines ? ["interpolate", ["linear"], ["zoom"], 1, 1.2, 5, 2.4] : ["interpolate", ["linear"], ["zoom"], 1, many ? 0.6 : 1, 5, many ? 1.2 : 1.8],
        }} />
      </GeoJSONSource>
      <GeoJSONSource id="dots" data={dots} hitbox={HITBOX} onPress={press}>
        <Layer id="dots" type="circle" layout={{ "circle-sort-key": ["+", ["get", "weight"], ["case", ["get", "main"], 10, 0]] }} paint={{
          "circle-color": ["case", ["get", "main"], C.ink, ["!=", ["get", "color"], ""], ["to-color", ["get", "color"], C.teal], scene.color ?? C.teal],
          "circle-stroke-color": C.white, "circle-stroke-width": scene.lines ? 0.6 : 1.2,
          "circle-radius": scene.lines
            ? ["interpolate", ["linear"], ["zoom"], 1, 1.2, 3, ["+", 1.4, ["*", 1.6, ["get", "weight"]]], 6, ["+", 3, ["*", 3, ["get", "weight"]]]]
            : ["interpolate", ["linear"], ["zoom"], 1, ["case", ["get", "main"], 5.5, ["+", many ? 1.6 : 2.4, ["*", many ? 3 : 2.4, ["get", "weight"]]]], 6, ["case", ["get", "main"], 8, ["+", 4, ["*", 4, ["get", "weight"]]]]],
        }} />
      </GeoJSONSource>
      {/* Apart from the dots, which would otherwise wait for the letters to download. Without a style there are none to draw with. */}
      {!!style.glyphs && (
        <GeoJSONSource id="names" data={dots}>
          <Layer {...named(false)} />
          <Layer {...named(true)} />
        </GeoJSONSource>
      )}
    </GlMap>
  );
}
