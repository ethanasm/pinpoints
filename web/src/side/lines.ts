// The lines on the Flights and Trains sides: routes and dots drawn by MapLibre on the one map, with a few names on top. Loaded after the page.
import { Marker, type GeoJSONSource, type MapMouseEvent } from "maplibre-gl";
import { boundsOf, type Box } from "../../../shared/geo.ts";
import { MARKS } from "../../../shared/look.ts";
import type { Ground } from "../basemap.ts";
import type { Stage } from "../stage/stage.ts";
import { getState } from "../store.ts";
import { distance } from "./globe.ts";
import type { Dot, Place, Scene } from "./scene.ts";
import { drawn, type Drawn, type Tracks } from "./tracks.ts";

export interface LineLook {
  /** Whether lines curve over the globe, as flights do. */
  curved: boolean;
  /** How near to look, for a scene with little in it. */
  closest: number;
}

export interface Lines {
  /** `tracks` are for lines along the railway, "loading" until they are here. `move` is whether the map goes to show a new scene. */
  draw(scene: Scene, ground: Ground, tracks?: Tracks | "loading", move?: boolean): void;
  /** Marks a place or a route while its row is pointed at, and one that is open for as long as it is. */
  hover(id: string): void;
  pick(id: string): void;
  /** Moves to show the scene again. */
  fit(): void;
  destroy(): void;
}

const ROUND = { "line-cap": "round", "line-join": "round" } as const;

export function createLines(stage: Stage, look: LineLook, events: { pick(id: string): void }): Lines {
  const { map } = stage;
  const container = map.getContainer();
  const phone = () => getState().phone;
  let scene: Scene = { key: "", routes: [], dots: [] };
  let ground: Ground = "night";
  let tracks: Tracks | "loading" | undefined;
  let drawing: Drawn[] = [];
  let hovered = "";
  let picked = "";
  let labels: Marker[] = [];
  let tip: Marker | undefined;

  const collection = <F>(features: F[]) => ({ type: "FeatureCollection" as const, features });
  const lines = () => collection(drawing.map(({ points, on }) => ({ type: "Feature" as const, properties: { on: `|${on.join("|")}|`, weight: Math.max(0, ...on.map((id) => busy.get(id) ?? 0)) }, geometry: { type: "LineString" as const, coordinates: points } })));
  const dots = () => collection(scene.dots.map(({ place, weight, main, color }) => ({ type: "Feature" as const, properties: { id: place.id, weight, main: !!main, color: color ?? "" }, geometry: { type: "Point" as const, coordinates: [place.lon, place.lat] } })));
  /** How much each place that isn't an end of the search matters, for how strong its line is. */
  let busy = new Map<string, number>();

  function paint(): void {
    if (!map.getLayer("routes")) return;
    const many = scene.routes.length > 300;
    const lit = hovered || picked;
    const night = ground === "night";
    const { route, rail } = MARKS;
    const plain = look.curved ? (night ? route.color : "#8a5a44") : rail[ground];
    map.setPaintProperty("routes", "line-color", scene.bold ? (night ? route.color : rail.route) : plain);
    map.setPaintProperty("routes", "line-width", scene.bold ? 4.5 : look.curved ? ["interpolate", ["linear"], ["zoom"], 1, ["+", many ? 0.5 : 0.8, ["get", "weight"]], 5, ["+", many ? 1 : 1.4, ["*", 1.6, ["get", "weight"]]]] : ["interpolate", ["linear"], ["zoom"], 1, 1.1, 5, 2.4]);
    // One that is pointed at or open stands out because the others step back.
    map.setPaintProperty("routes", "line-opacity", scene.bold ? 1 : lit ? 0.16 : look.curved ? ["+", many ? 0.2 : 0.32, ["*", 0.45, ["get", "weight"]]] : 1);
    map.setFilter("lit", ["in", `|${lit}|`, ["get", "on"]]);
    map.setPaintProperty("dots", "circle-color", ["case", ["get", "main"], MARKS.route.picked, ["==", ["get", "id"], lit], MARKS.route.picked, ["!=", ["get", "color"], ""], ["get", "color"], scene.color ?? (night ? route.end : plain)]);
    map.setPaintProperty("dots", "circle-stroke-color", night ? "#0b3f45" : "#ffffff");
    map.setPaintProperty("dots", "circle-stroke-width", ["case", ["get", "main"], 1.5, scene.lines || (!!tracks && !scene.bold) ? 0.6 : 1]);
    map.setPaintProperty("dots", "circle-opacity", lit ? ["case", ["any", ["get", "main"], ["==", ["get", "id"], lit]], 1, 0.35] : 1);
    map.setPaintProperty("dots", "circle-stroke-opacity", lit ? ["case", ["any", ["get", "main"], ["==", ["get", "id"], lit]], 1, 0.35] : 1);
    map.setPaintProperty("dots", "circle-radius", scene.lines
      ? ["interpolate", ["linear"], ["zoom"], 1, 1, 3, ["+", 1.4, ["*", 1.6, ["get", "weight"]]], 6, ["+", 3, ["*", 3, ["get", "weight"]]]]
      : ["interpolate", ["linear"], ["zoom"], 1, ["case", ["get", "main"], 6, ["+", 1.6, ["*", 3, ["get", "weight"]]]], 6, ["case", ["get", "main"], 8, ["+", 3.5, ["*", 4, ["get", "weight"]]]]]);
  }

  const none = collection<never>([]);
  const takeOff = stage.lay({
    sources: { routes: { type: "geojson", data: none }, dots: { type: "geojson", data: none } },
    namesFrom: 4.5,
    layers: [
      { id: "routes", type: "line", source: "routes", layout: ROUND, paint: { "line-color": MARKS.route.color } },
      { id: "lit", type: "line", source: "routes", layout: ROUND, filter: ["in", "||", ["get", "on"]], paint: { "line-color": MARKS.route.picked, "line-width": 3 } },
      { id: "dots", type: "circle", source: "dots", layout: { "circle-sort-key": ["+", ["get", "weight"], ["case", ["get", "main"], 10, 0]] }, paint: { "circle-color": MARKS.route.end, "circle-pitch-alignment": "map" } },
    ],
  }, () => { feed(); paint(); });
  function feed(): void {
    map.getSource<GeoJSONSource>("routes")?.setData(lines());
    map.getSource<GeoJSONSource>("dots")?.setData(dots());
  }

  // --- Names ---
  /** A city's airports share one name when the search is for all of them. */
  const called = (place: Place) => (scene.dots.filter((d) => d.main && d.place.city === place.city).length > 1 ? place.city : place.label);
  const words = ({ place, note }: Dot) => [called(place), note].filter(Boolean).join(" ");
  function tag(text: string, main: boolean): HTMLElement {
    const element = document.createElement("div");
    element.className = main ? "tag main" : "tag";
    element.setAttribute("aria-hidden", "true");
    element.textContent = text;
    return element;
  }
  /** Names wherever one fits without touching another, the ones that matter most first. */
  function name(): void {
    for (const label of labels) label.remove();
    labels = [];
    const open = stage.open();
    const most = phone() ? 7 : 18;
    const floor = open.bottom - (phone() ? 32 : 34);
    const taken: [number, number, number, number][] = [];
    const lit = hovered || picked;
    const sorted = scene.dots.filter((d) => !stage.behind(d.place.lon, d.place.lat) && (!lit || d.main || d.place.id === lit)).sort((a, b) => Number(!!b.main) - Number(!!a.main) || b.weight - a.weight);
    const at = (dot: Dot) => map.project([dot.place.lon, dot.place.lat]);
    for (const p of sorted.filter((d) => d.main).map(at)) taken.push([p.x - 6, p.y - 6, p.x + 6, p.y + 6]);
    const cities = new Set<string>();
    for (const dot of sorted) {
      if (labels.length >= most) break;
      const { x, y } = at(dot);
      if (x < open.left || y < open.top || x > open.right || y > open.bottom || cities.has(dot.place.city)) continue;
      const w = words(dot).length * 7.2 + 18;
      for (const [anchor, left, top] of [["left", x + 10, y - 12], ["right", x - 10 - w, y - 12], ["bottom", x - w / 2, y - 34], ["top", x - w / 2, y + 10]] as const) {
        const box = [left - 3, top - 3, left + w + 3, top + 27] as [number, number, number, number];
        if (left < open.left + 4 || left + w > open.right - 4 || top < open.top + 4 || top + 24 > floor) continue;
        if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
        taken.push(box);
        cities.add(dot.place.city);
        labels.push(new Marker({ element: tag(words(dot), !!dot.main || dot.place.id === lit), anchor, offset: anchor === "left" ? [10, 0] : anchor === "right" ? [-10, 0] : anchor === "bottom" ? [0, -10] : [0, 10] }).setLngLat([dot.place.lon, dot.place.lat]).addTo(map));
        break;
      }
    }
  }

  // --- Moving ---
  let still = true;
  /** Everything, or when that's more than the map can hold, the busiest part around the main places. */
  function fit(): void {
    still = true;
    if (!scene.dots.length) return;
    const mains = scene.dots.filter((d) => d.main);
    const home = (mains[0] ?? [...scene.dots].sort((a, b) => b.weight - a.weight)[0]!).place;
    const near = [...scene.dots].sort((a, b) => Number(!!b.main) - Number(!!a.main) || distance(home, a.place) - distance(home, b.place));
    const { width, height } = stage.open();
    // The globe itself, when the scene goes round more of it than can be seen at once.
    const whole = () => {
      const middle = mains.length === 1 || !mains.length ? home : { lat: (mains[0]!.place.lat + mains[1]!.place.lat) / 2, lon: home.lon };
      stage.globe(middle.lon, Math.max(-35, Math.min(48, middle.lat)), Math.min(width, height) * (phone() ? 0.56 : 0.47));
    };
    const box = boundsOf(near.slice(0, Math.max(mains.length || 1, Math.ceil(near.length * 0.9))).map((d) => d.place));
    if (!box || box[2] - box[0] > 75 || box[3] - box[1] > 50) return whole();
    const points: { lat: number; lon: number }[] = [{ lat: box[1], lon: box[0] }, { lat: box[3], lon: box[2] }];
    if (scene.routes.length < 60) for (const line of drawing) points.push(...line.points.map(([lon, lat]) => ({ lat, lon })));
    stage.fit((boundsOf(points) ?? box) as Box, phone() ? { all: 34, bottom: 44 } : { all: 64 }, look.closest);
  }

  // --- Pointing ---
  const HAND = "pointer";
  const under = (point: { x: number; y: number }): string => {
    if (!map.getLayer("dots")) return "";
    const reach = phone() ? 16 : 8;
    const found = map.queryRenderedFeatures([[point.x - reach, point.y - reach], [point.x + reach, point.y + reach]], { layers: ["dots"] });
    const off = (f: (typeof found)[number]) => { const [lon, lat] = (f.geometry as unknown as { coordinates: [number, number] }).coordinates; const p = map.project([lon, lat]); return Math.hypot(p.x - point.x, p.y - point.y); };
    return (found.sort((a, b) => off(a) - off(b))[0]?.properties["id"] as string | undefined) ?? "";
  };
  /** What runs along the line under the pointer. */
  const running = (point: { x: number; y: number }): { id: string; name: string }[] => {
    if (!map.getLayer("routes") || !scene.routes.some(([, , on]) => on)) return [];
    const reach = phone() ? 10 : 5;
    const ids = new Set(map.queryRenderedFeatures([[point.x - reach, point.y - reach], [point.x + reach, point.y + reach]], { layers: ["routes"] }).flatMap((f) => String(f.properties["on"] ?? "").split("|").filter(Boolean)));
    return [...new Map(scene.routes.flatMap(([, , on]) => on ?? []).map((o) => [o.id, o])).values()].filter((o) => ids.has(o.id));
  };
  function say(text: string, at: { lng: number; lat: number }): void {
    tip?.remove();
    tip = new Marker({ element: tag(text, true), anchor: "bottom", offset: [0, -10] }).setLngLat(at).addTo(map);
  }
  function hover(id: string): void {
    if (id === hovered) return;
    hovered = id;
    tip?.remove();
    tip = undefined;
    const dot = scene.dots.find((d) => d.place.id === id);
    if (dot && !stage.behind(dot.place.lon, dot.place.lat)) say(words(dot), { lng: dot.place.lon, lat: dot.place.lat });
    paint();
  }
  const listeners = [
    map.on("moveend", name),
    map.on("resize", () => { if (still) fit(); else name(); }),
    map.on("movestart", (event) => {
      if ((event as { originalEvent?: Event }).originalEvent) still = false;
      for (const label of labels) label.remove();
      labels = [];
    }),
    map.on("mousemove", (event: MapMouseEvent) => {
      const id = under(event.point);
      const on = id ? [] : running(event.point);
      map.getCanvas().style.cursor = id || on.length === 1 ? HAND : "";
      hover(id || (on.length === 1 ? on[0]!.id : ""));
      if (on.length) say(on.length < 3 ? on.map((o) => o.name).join(" and ") : `${on[0]!.name} and ${on.length - 1} more`, event.lngLat);
      else if (!id) tip?.remove();
    }),
    map.on("mouseout", () => hover("")),
    map.on("click", (event: MapMouseEvent) => {
      const on = running(event.point);
      const id = under(event.point) || (on.length === 1 ? on[0]!.id : "");
      if (id) events.pick(id);
    }),
  ];

  return {
    draw(next, on, along, move = true) {
      // The lines can reach further than the dots, so once they are here the map looks again.
      const moved = next.key !== scene.key || (still && along !== tracks);
      scene = next;
      ground = on;
      tracks = along;
      drawing = drawn(scene, look.curved, tracks);
      busy = new Map(scene.dots.filter((d) => !d.main).map((d) => [d.place.id, d.weight]));
      hover("");
      feed();
      paint();
      if (moved && move) fit();
      else if (!map.isMoving()) name();
    },
    hover,
    pick(id) { if (id !== picked) { picked = id; paint(); if (!map.isMoving()) name(); } },
    fit,
    destroy() {
      for (const listener of listeners) listener.unsubscribe();
      for (const label of labels) label.remove();
      tip?.remove();
      map.getCanvas().style.cursor = "";
      takeOff();
    },
  };
}
