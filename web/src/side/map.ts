// The map of routes on the Flights and Trains sides: lines and dots drawn by MapLibre, with a few names on top. Loaded after the page.
import { Marker, type GeoJSONSource } from "maplibre-gl";
import { openGround } from "../ground.ts";
import type { MapProblem } from "../store.ts";
import { arc } from "./arcs.ts";
import { distance } from "./globe.ts";

const TEAL = "#0e6470";
const INK = "#2a2b36";

/** An airport or a town. */
export interface Place {
  id: string;
  label: string;
  /** What it shares with others of the same city. */
  city: string;
  lat: number;
  lon: number;
}

export interface Dot {
  place: Place;
  /** How much it matters, for its size and for whose name shows first. */
  weight: number;
  /** An end of the search, always named. */
  main?: boolean;
  /** After its name: the number of hotels. */
  note?: string;
  /** Its own colour, in place of the scene's. */
  color?: string;
}

export interface Scene {
  /** Changes when the map should move to show it all. */
  key: string;
  /** `on` is what runs there, to light it up while its row is pointed at, or to open it from the map. */
  routes: [from: Place, to: Place, on?: { id: string; name: string }[]][];
  dots: Dot[];
  /** The colour of the dots, when a hotel chain is picked. */
  color?: string;
  /** One route, drawn thicker. */
  bold?: boolean;
  /** The lines are what it is about, so the dots stay small. */
  lines?: boolean;
}

/** What differs between the sides: the credit for the lines, and whether they curve over the globe. */
export interface Look {
  credit: { wide: string; narrow: string };
  curved: boolean;
  /** How near to look, for a scene with little in it. */
  closest: number;
}

export interface LineMap {
  draw(scene: Scene): void;
  hover(id: string): void;
  retry(): void;
  destroy(): void;
}

export function createLineMap(container: HTMLElement, phone: () => boolean, look: Look, events: { pick(id: string): void; problem(problem: MapProblem): void }): LineMap {
  const { map, retry, destroy } = openGround(container, phone(), look.credit, events.problem);
  let scene: Scene = { key: "", routes: [], dots: [] };
  let hovered = "";
  let labels: Marker[] = [];
  let tip: Marker | undefined;

  const way = (a: Place, b: Place): [number, number][] => (look.curved ? arc(a, b) : [[a.lon, a.lat], [b.lon, b.lat]]);
  const lines = () => ({
    type: "FeatureCollection" as const,
    features: scene.routes.map(([a, b, on]) => ({ type: "Feature" as const, properties: { a: a.id, b: b.id, on: on ? `|${on.map((o) => o.id).join("|")}|` : "" }, geometry: { type: "LineString" as const, coordinates: way(a, b) } })),
  });
  const dots = () => ({
    type: "FeatureCollection" as const,
    features: scene.dots.map(({ place, weight, main, color }) => ({ type: "Feature" as const, properties: { id: place.id, weight, main: !!main, color: color ?? "" }, geometry: { type: "Point" as const, coordinates: [place.lon, place.lat] } })),
  });

  function paint(): void {
    if (!map.getSource("routes")) return;
    const many = scene.routes.length > 300;
    map.setPaintProperty("routes", "line-width", scene.bold ? 3 : scene.lines ? ["interpolate", ["linear"], ["zoom"], 1, 1.2, 5, 2.4] : ["interpolate", ["linear"], ["zoom"], 1, many ? 0.6 : 1, 5, many ? 1.2 : 1.8]);
    map.setPaintProperty("routes", "line-opacity", scene.bold ? 1 : scene.lines ? 0.75 : many ? 0.28 : 0.42);
    map.setPaintProperty("dots", "circle-color", ["case", ["get", "main"], INK, ["!=", ["get", "color"], ""], ["get", "color"], scene.color ?? TEAL]);
    map.setPaintProperty("dots", "circle-stroke-width", scene.lines ? 0.6 : 1.2);
    map.setPaintProperty("dots", "circle-radius", scene.lines ? ["interpolate", ["linear"], ["zoom"], 1, 1.2, 3, ["+", 1.4, ["*", 1.6, ["get", "weight"]]], 6, ["+", 3, ["*", 3, ["get", "weight"]]]] : ["interpolate", ["linear"], ["zoom"], 1, ["case", ["get", "main"], 5.5, ["+", many ? 1.6 : 2.4, ["*", many ? 3 : 2.4, ["get", "weight"]]]], 6, ["case", ["get", "main"], 8, ["+", 4, ["*", 4, ["get", "weight"]]]]]);
    map.setFilter("lit", ["any", ["==", ["get", "a"], hovered], ["==", ["get", "b"], hovered], ["in", `|${hovered}|`, ["get", "on"]]]);
  }

  /** A new background clears what was on it, so this runs again after each. */
  function lay(): void {
    if (map.getSource("routes")) return;
    map.addSource("routes", { type: "geojson", data: lines() });
    map.addSource("dots", { type: "geojson", data: dots() });
    // The background's own names would fight with these.
    for (const layer of map.getStyle().layers) if (layer.type === "symbol") map.setLayerZoomRange(layer.id, Math.max(4, layer.minzoom ?? 0), layer.maxzoom ?? 24);
    map.addLayer({ id: "routes", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": TEAL } });
    map.addLayer({ id: "lit", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": TEAL, "line-width": 3 } });
    map.addLayer({ id: "dots", type: "circle", source: "dots", layout: { "circle-sort-key": ["+", ["get", "weight"], ["case", ["get", "main"], 10, 0]] }, paint: { "circle-stroke-color": "#fff", "circle-stroke-width": 1.2 } });
    paint();
  }
  map.on("style.load", lay);

  // --- Names ---
  /** A city's airports share one name when the search is for all of them. */
  const called = (place: Place) => (scene.dots.filter((d) => d.main && d.place.city === place.city).length > 1 ? place.city : place.label);
  function nameTag({ place, main, note }: Dot, lit = false): HTMLElement {
    const element = document.createElement("div");
    element.className = main || lit ? "tag main" : "tag";
    element.setAttribute("aria-hidden", "true");
    element.textContent = [called(place), note].filter(Boolean).join(" ");
    return element;
  }
  /** Names wherever one fits without touching another, the ones that matter most first. */
  function name(): void {
    for (const label of labels) label.remove();
    labels = [];
    const { clientWidth: width, clientHeight: height } = container;
    const most = phone() ? 7 : 16;
    // On a phone the credits take one line or two.
    const top = container.querySelector(".maplibregl-ctrl-attrib")?.getBoundingClientRect().top;
    const floor = Math.min(height - (phone() ? 52 : 30), (top ?? Infinity) - container.getBoundingClientRect().top - 4);
    const taken: [number, number, number, number][] = [];
    const sorted = [...scene.dots].sort((a, b) => Number(!!b.main) - Number(!!a.main) || b.weight - a.weight);
    const at = (dot: Dot) => {
      const p = map.project([dot.place.lon, dot.place.lat]);
      const world = 512 * 2 ** map.getZoom();
      // The copy of the world nearest the middle.
      return { x: p.x - Math.round((p.x - width / 2) / world) * world, y: p.y };
    };
    const mains = sorted.filter((d) => d.main).map(at);
    for (const p of mains) taken.push([p.x - 6, p.y - 6, p.x + 6, p.y + 6]);
    let cities = new Set<string>();
    for (const dot of sorted) {
      if (labels.length >= most) break;
      const { x, y } = at(dot);
      if (x < 0 || y < 0 || x > width || y > height || cities.has(dot.place.city)) continue;
      const w = [called(dot.place), dot.note].filter(Boolean).join(" ").length * 7.2 + 18;
      for (const [anchor, left, top] of [["left", x + 10, y - 12], ["right", x - 10 - w, y - 12], ["bottom", x - w / 2, y - 34], ["top", x - w / 2, y + 10]] as const) {
        const box = [left - 3, top - 3, left + w + 3, top + 27] as [number, number, number, number];
        if (left < 4 || left + w > width - 4 || top < 4 || top + 24 > floor || (!phone() && left + w > width - 60 && top < 110)) continue;
        if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
        taken.push(box);
        cities = cities.add(dot.place.city);
        labels.push(new Marker({ element: nameTag(dot), anchor, offset: anchor === "left" ? [10, 0] : anchor === "right" ? [-10, 0] : anchor === "bottom" ? [0, -10] : [0, 10] }).setLngLat([dot.place.lon, dot.place.lat]).addTo(map));
        break;
      }
    }
  }
  map.on("moveend", name);
  // The credits grow to two lines once the map's own sources load, after the names are first placed.
  const credits = container.querySelector(".maplibregl-ctrl-attrib");
  if (credits) new ResizeObserver(name).observe(credits);
  map.on("resize", () => { if (still) fit(); else name(); });

  // --- Moving ---
  let still = true;
  map.on("movestart", (event) => { if ((event as { originalEvent?: Event }).originalEvent) still = false; });
  /** Everything, or when that's more than the map can hold, the busiest part around the main places. */
  function fit(): void {
    still = true;
    if (!scene.dots.length) return name();
    const padding = phone() ? { top: 40, left: 34, right: 34, bottom: 64 } : { top: 56, left: 56, right: 72, bottom: 48 };
    const mains = scene.dots.filter((d) => d.main);
    const home = (mains[0] ?? [...scene.dots].sort((a, b) => b.weight - a.weight)[0]!).place;
    const near = [...scene.dots].sort((a, b) => Number(!!b.main) - Number(!!a.main) || distance(home, a.place) - distance(home, b.place));
    const least = phone() ? 1.4 : 0.65;
    for (const share of [1, 0.9, 0.75, 0.6]) {
      const part = near.slice(0, Math.max(mains.length || 1, Math.ceil(near.length * share)));
      // Longitudes east or west of home, so that home stays in the middle rather than the shortest box.
      const across = (lon: number) => home.lon + ((((lon - home.lon + 180) % 360) + 360) % 360) - 180;
      const points = part.map(({ place }) => ({ lat: place.lat, lon: across(place.lon) }));
      const inside = new Set(part.map((d) => d.place.id));
      // The curves too, except far north, where a flat map stretches without end.
      if (scene.routes.length < 60) for (const [a, b] of scene.routes) if (inside.has(a.id) && inside.has(b.id)) points.push(...way(a, b).map(([lon, lat]) => ({ lat: Math.min(lat, 72), lon: across(lon) })));
      const [lats, lons] = [points.map((p) => p.lat), points.map((p) => p.lon)];
      const view = map.cameraForBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding, maxZoom: look.closest });
      if (!view || view.zoom === undefined) continue;
      if (view.zoom < least && share > 0.6 && near.length > 4) continue;
      map.jumpTo({ ...view, zoom: Math.max(view.zoom, phone() ? 0.4 : 0.65) });
      break;
    }
    name();
  }

  // --- Pointing ---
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
    const element = document.createElement("div");
    element.className = "tag main";
    element.setAttribute("aria-hidden", "true");
    element.textContent = text;
    tip = new Marker({ element, anchor: "bottom", offset: [0, -10] }).setLngLat(at).addTo(map);
  }
  function hover(id: string): void {
    if (id === hovered) return;
    hovered = id;
    tip?.remove();
    tip = undefined;
    const dot = scene.dots.find((d) => d.place.id === id);
    tip = dot && new Marker({ element: nameTag(dot, true), anchor: "bottom", offset: [0, -10] }).setLngLat([dot.place.lon, dot.place.lat]).addTo(map);
    paint();
  }
  map.on("mousemove", (event) => {
    const id = under(event.point);
    const on = id ? [] : running(event.point);
    map.getCanvas().style.cursor = id || on.length === 1 ? "pointer" : "";
    hover(id || (on.length === 1 ? on[0]!.id : ""));
    if (!id) tip?.remove();
    if (on.length) say(on.length < 3 ? on.map((o) => o.name).join(" and ") : `${on[0]!.name} and ${on.length - 1} more`, event.lngLat);
  });
  map.on("mouseout", () => hover(""));
  map.on("click", (event) => {
    const on = running(event.point);
    const id = under(event.point) || (on.length === 1 ? on[0]!.id : "");
    if (id) events.pick(id);
  });

  return {
    draw(next) {
      const moved = next.key !== scene.key;
      scene = next;
      hover("");
      map.getSource<GeoJSONSource>("routes")?.setData(lines());
      map.getSource<GeoJSONSource>("dots")?.setData(dots());
      paint();
      if (moved) fit();
      else name();
    },
    hover,
    retry,
    destroy,
  };
}
