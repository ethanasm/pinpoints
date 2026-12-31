// The live map of routes for Flights and Trains: lines, dots and names, all drawn by MapLibre.
import { Camera, GeoJSONSource, Layer, Map as GlMap, type CameraRef, type PressEventWithFeatures, type FilterSpecification, type StyleSpecification } from "@maplibre/maplibre-react-native";
import type { Feature, FeatureCollection, Point } from "geojson";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions, type NativeSyntheticEvent } from "react-native";
import { arc } from "../../../web/src/side/arcs.ts";
import { distance } from "../../../web/src/side/globe.ts";
import type { Dot, Place, Scene } from "../../../web/src/side/scene.ts";
import { useMapStyle } from "../map.tsx";
import { BRAND, DARK, GROUND, LIGHT, MARKS, NIGHT } from "../../../shared/look.ts";
import type { Ground } from "../../../web/src/basemap.ts";
import { glide } from "../motion.ts";
import { useDark } from "../theme.ts";
import { frame, runsOff, type Frame } from "./frame.ts";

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

const nameSize = (main: boolean) => (main ? 14 : 12.5);

function dotsOf({ dots }: Scene, at: Frame | null, width: number): FeatureCollection {
  /** A city's airports share one name when the search is for all of them. */
  const shared = (place: Place) => dots.filter((d) => d.main && d.place.city === place.city).length > 1;
  const named = new Set<string>();
  // The ones that matter most first, since each city is named once.
  const sorted = [...dots].sort((a, b) => Number(!!b.main) - Number(!!a.main) || b.weight - a.weight);
  const feature = ({ place, weight, main, note, color }: Dot): Feature => {
    const again = named.has(place.city);
    named.add(place.city);
    const name = again ? "" : [main && shared(place) ? place.city : place.label, note].filter(Boolean).join(" ");
    return { type: "Feature", properties: { id: place.id, weight, main: !!main, color: color ?? "", name, left: !!at && runsOff(at, place, name, nameSize(!!main), width) }, geometry: { type: "Point", coordinates: [place.lon, place.lat] } };
  };
  return { type: "FeatureCollection", features: sorted.map(feature) };
}

const PAINT: Record<Ground, { line: string; dot: string; name: string }> = {
  light: { line: MARKS.rail.light, dot: LIGHT.deep, name: LIGHT.ink },
  dark: { line: MARKS.rail.dark, dot: DARK.deep, name: DARK.ink },
  night: { line: MARKS.route.color, dot: MARKS.route.end, name: NIGHT.ink },
};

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
  const dark = useDark();
  // Flights are over the globe at night, whatever the phone is set to.
  const ground: Ground = curved ? "night" : dark ? "dark" : "light";
  const paint = PAINT[ground];
  const base = useMapStyle(ground);
  const style = useMemo(() => quiet(base), [base]);
  const camera = useRef<CameraRef>(null);
  const { width, height } = useWindowDimensions();
  const padding = { top: top + 16, bottom: bottom + 36, left: 34, right: 34 };
  const look = () => frame(scene, width - 68, Math.max(120, height - padding.top - padding.bottom), { curved, closest });
  const [lines, dots] = useMemo(() => [linesOf(scene, curved), dotsOf(scene, look(), width)], [scene, width]);
  const [initial] = useState(() => { const at = look(); return at ? { ...at, padding } : undefined; });

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const at = look();
    if (at) camera.current?.easeTo({ ...at, padding, duration: glide() });
    // Only when it shows something else, not when the list is dragged.
  }, [scene.key]);

  const press = ({ nativeEvent: { features, lngLat } }: NativeSyntheticEvent<PressEventWithFeatures>) => {
    const at = { lon: lngLat[0], lat: lngLat[1] };
    const off = (f: Feature) => { const [lon, lat] = (f.geometry as Point).coordinates as [number, number]; return distance(at, { lat, lon }); };
    const nearest = features.filter((f) => f.geometry.type === "Point").sort((a, b) => off(a) - off(b))[0];
    if (nearest) onPick(String(nearest.properties?.["id"]));
  };

  const many = scene.routes.length > 300;
  /** Names go to the right of their dot first. Where that would run off the screen they go to the left or, without room there, are left out. */
  const named = (main: boolean, left: boolean) => ({
    id: `name${main ? "-main" : ""}${left ? "-left" : ""}`, type: "symbol" as const, filter: ["all", ["==", ["get", "main"], main], ["==", ["get", "left"], left]] as FilterSpecification,
    layout: {
      "text-field": ["get", "name"] as ["get", string], "text-font": [main ? "Noto Sans Bold" : "Noto Sans Regular"], "text-size": nameSize(main),
      "text-variable-anchor": left ? ["right" as const] : ["left" as const, "right" as const, "bottom" as const, "top" as const], "text-radial-offset": 0.8, "text-justify": "auto" as const,
      "symbol-sort-key": ["-", ["get", "weight"]] as ["-", ["get", string]],
    },
    paint: { "text-color": paint.name, "text-halo-color": GROUND[ground].halo, "text-halo-width": 1.8 },
  });
  return (
    // Its dots can't be read out one by one, and the list has them all. A double tap with VoiceOver would land on
    // whatever is in the middle, so it does nothing.
    <View style={StyleSheet.absoluteFill} accessible accessibilityRole="image" accessibilityLabel="Map of what the list shows" onAccessibilityTap={() => {}}>
      <GlMap style={StyleSheet.absoluteFill} mapStyle={style} touchRotate={false} touchPitch={false} compass={false} logo={false} attribution={false}>
        <Camera ref={camera} maxZoom={MAX_ZOOM} initialViewState={initial} />
        <GeoJSONSource id="routes" data={lines}>
          <Layer id="routes" type="line" layout={{ "line-cap": "round", "line-join": "round" }} paint={{
            "line-color": scene.bold ? MARKS.route.picked : paint.line, "line-opacity": scene.bold ? 1 : scene.lines ? 0.75 : many ? 0.28 : 0.42,
            "line-width": scene.bold ? 3 : scene.lines ? ["interpolate", ["linear"], ["zoom"], 1, 1.2, 5, 2.4] : ["interpolate", ["linear"], ["zoom"], 1, many ? 0.6 : 1, 5, many ? 1.2 : 1.8],
          }} />
        </GeoJSONSource>
        <GeoJSONSource id="dots" data={dots} hitbox={HITBOX} onPress={press}>
          <Layer id="dots" type="circle" layout={{ "circle-sort-key": ["+", ["get", "weight"], ["case", ["get", "main"], 10, 0]] }} paint={{
            "circle-color": ["case", ["get", "main"], BRAND.coral, ["!=", ["get", "color"], ""], ["to-color", ["get", "color"], paint.dot], scene.color ?? paint.dot],
            "circle-stroke-color": LIGHT.panel, "circle-stroke-width": scene.lines ? 0.6 : 1.2,
            "circle-radius": scene.lines
              ? ["interpolate", ["linear"], ["zoom"], 1, 1.2, 3, ["+", 1.4, ["*", 1.6, ["get", "weight"]]], 6, ["+", 3, ["*", 3, ["get", "weight"]]]]
              : ["interpolate", ["linear"], ["zoom"], 1, ["case", ["get", "main"], 5.5, ["+", many ? 1.6 : 2.4, ["*", many ? 3 : 2.4, ["get", "weight"]]]], 6, ["case", ["get", "main"], 8, ["+", 4, ["*", 4, ["get", "weight"]]]]],
          }} />
        </GeoJSONSource>
        {/* Apart from the dots, which would otherwise wait for the letters to download. Without a style there are none to draw with. */}
        {!!style.glyphs && (
          <GeoJSONSource id="names" data={dots}>
            <Layer {...named(false, true)} />
            <Layer {...named(false, false)} />
            <Layer {...named(true, true)} />
            <Layer {...named(true, false)} />
          </GeoJSONSource>
        )}
      </GlMap>
    </View>
  );
}
