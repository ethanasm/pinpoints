// The lines on the Flights and Trains sides: routes and dots drawn by MapLibre on the one map, with a few names on top. Loaded after the page.
import { Marker, type ExpressionSpecification, type GeoJSONSource, type MapMouseEvent } from "maplibre-gl";
import { boundsOf, type Box } from "../../../shared/geo.ts";
import { BRAND, MARKS } from "../../../shared/look.ts";
import type { Ground } from "../basemap.ts";
import { globeAround, lookOfGlobe, type View as Camera } from "../stage/camera.ts";
import { calm, type Stage } from "../stage/stage.ts";
import { getState } from "../store.ts";
import { arc, drawable } from "./arcs.ts";
import { drift } from "./drift.ts";
import { distance } from "./globe.ts";
import type { Dot, Place, Scene } from "./scene.ts";
import { drawn, type Drawn, type Tracks } from "./tracks.ts";

export interface LineLook {
  /** Whether lines curve over the globe, as flights do. */
  curved: boolean;
  /** How near to look, for a scene with little in it. */
  closest: number;
  /** Where it looked before, for someone who comes back to it. Without this it goes to show the first scene. */
  from?: Camera;
}

/** A place that is open among many: the route there by itself, or `all` of them with that one among them. Each end goes by one name, however many airports it has. */
export interface Focus { all: boolean; ends: { name: string; ids: readonly string[] }[] }

export interface Lines {
  /** `tracks` are for lines along the railway, "loading" until they are here. `move` is whether the map goes to show a new scene. */
  draw(scene: Scene, ground: Ground, tracks?: Tracks | "loading", move?: boolean): void;
  /** Marks a place or a route while its row is pointed at. */
  hover(id: string): void;
  /** Marks what is open, for as long as it is: a place, or all the airports of a city. */
  pick(ids: readonly string[], focus?: Focus | undefined): void;
  /** Moves to show the scene again. */
  fit(): void;
  destroy(): void;
}

/** The most routes that have a light drifting along them. */
const LIGHTS = 40;
/** From this zoom on the background has names of its own. */
const NAMED = 4.5;
/** A place that isn't what the map is about just now. */
const QUIET = "#93bcbf";
const ROUND = { "line-cap": "round", "line-join": "round" } as const;

export function createLines(stage: Stage, look: LineLook, events: { pick(id: string): void; /** What the pointer is over on the map, or "". */ hover?(id: string): void }): Lines {
  const { map } = stage;
  const container = map.getContainer();
  const phone = () => getState().phone;
  let scene: Scene = { key: "", routes: [], dots: [] };
  let ground: Ground = "night";
  let tracks: Tracks | "loading" | undefined;
  let drawing: Drawn[] = [];
  let hovered = "";
  let picked: readonly string[] = [];
  let focus: Focus | undefined;
  /** Whether the map goes to show what is drawn. */
  let moves = true;
  /** Where the map was when the page was left, for the first scene it shows. */
  let from = look.from;
  let first = true;
  const show = (before?: boolean) => { if (from) stage.go(from, { jump: true }); else fit(before); };
  let labels: { marker: Marker; id: string }[] = [];
  let tip: Marker | undefined;

  const collection = <F>(features: F[]) => ({ type: "FeatureCollection" as const, features });
  const lines = () => collection(drawing.map(({ points, on }) => ({ type: "Feature" as const, properties: { on: `|${on.join("|")}|`, weight: Math.max(0, ...on.map((id) => busy.get(id) ?? 0)) }, geometry: { type: "MultiLineString" as const, coordinates: look.curved ? drawable(points) : [points] } })));
  const dots = () => collection(scene.dots.map(({ place, weight, main, ring, color }) => ({ type: "Feature" as const, properties: { id: place.id, weight, main: !!main, ring: !!ring, color: color ?? "" }, geometry: { type: "Point" as const, coordinates: [place.lon, place.lat] } })));
  /** How much each place that isn't an end of the search matters, for how strong its line is. */
  let busy = new Map<string, number>();

  /** What stands out: the one pointed at, or else what is open. */
  const lit = () => (alone() && hovered ? [...picked, hovered] : hovered ? [hovered] : picked);
  /** One route by itself, with every other place only a dot. */
  const alone = () => !!focus && !focus.all && picked.length > 0;
  const endOf = (id: string) => focus?.ends.find(({ ids }) => ids.includes(id))?.name;
  const isLit = (d: Dot) => lit().includes(d.place.id);
  /** The routes with a light on them: the busiest, or only the ones that stand out. */
  let lights: Drawn[] = [];
  function light(): void {
    // Nothing moves while two places are compared.
    if (alone()) { lights = []; return; }
    const ids = lit();
    const weight = ({ on }: Drawn) => Math.max(0, ...on.map((id) => busy.get(id) ?? 0));
    lights = (ids.length ? drawing.filter(({ on }) => on.some((id) => ids.includes(id))) : [...drawing].sort((a, b) => weight(b) - weight(a))).slice(0, LIGHTS);
  }

  function paint(): void {
    light();
    if (!map.getLayer("routes")) return;
    const many = scene.routes.length > 300;
    const ids = lit();
    const some = ids.length > 0;
    const here = ["in", ["get", "id"], ["literal", [...ids]]] as ExpressionSpecification;
    const night = ground === "night";
    const { route, rail } = MARKS;
    const plain = look.curved ? (night ? route.color : "#8a5a44") : rail[ground];
    map.setPaintProperty("routes", "line-color", scene.bold ? (night ? route.color : rail.route) : plain);
    map.setPaintProperty("routes", "line-width", scene.bold ? 4.5 : look.curved ? ["interpolate", ["linear"], ["zoom"], 1, ["+", many ? 0.4 : 0.8, ["*", many ? 0.5 : 1, ["get", "weight"]]], 5, ["+", many ? 1 : 1.4, ["*", 1.6, ["get", "weight"]]]] : ["interpolate", ["linear"], ["zoom"], 1, 1.1, 5, 2.4]);
    // One that is pointed at or open stands out because the others step back.
    map.setPaintProperty("routes", "line-opacity", scene.bold ? 1 : alone() ? 0 : some ? 0.16 : look.curved ? ["+", many ? 0.1 : 0.32, ["*", many ? 0.22 : 0.45, ["get", "weight"]]] : 1);
    map.setFilter("lit", ["any", ...ids.map((id) => ["in", `|${id}|`, ["get", "on"]] as ExpressionSpecification)]);
    map.setPaintProperty("lit", "line-width", alone() ? 4 : 3);
    map.setPaintProperty("glow", "line-opacity", alone() ? 0.2 : 0);
    map.setPaintProperty("glows", "circle-opacity", alone() ? 0.28 : 0);
    map.setFilter("glow", map.getFilter("lit")!);
    map.setFilter("glows", ["any", ["get", "main"], here]);
    map.setFilter("ends", alone() ? ["any", ["get", "main"], here] : ["get", "main"]);
    map.setPaintProperty("dots", "circle-color", ["case", ["get", "ring"], "#ffffff", ["get", "main"], MARKS.route.picked, here, MARKS.route.picked, ["!=", ["get", "color"], ""], ["get", "color"], alone() ? QUIET : scene.color ?? (night ? route.end : plain)]);
    map.setPaintProperty("dots", "circle-stroke-color", ["case", ["get", "ring"], ["case", here, MARKS.route.picked, plain], night && !scene.color ? BRAND.teal : "#ffffff"]);
    map.setPaintProperty("dots", "circle-stroke-width", ["case", ["get", "ring"], 3, ["get", "main"], 1.5, scene.lines || (!!tracks && !scene.bold) ? 0.6 : 1]);
    map.setPaintProperty("dots", "circle-opacity", some ? ["case", ["any", ["get", "main"], here], 1, 0.35] : 1);
    map.setPaintProperty("dots", "circle-stroke-opacity", some ? ["case", ["any", ["get", "main"], here], 1, 0.35] : 1);
    map.setPaintProperty("dots", "circle-radius", scene.lines
      ? ["interpolate", ["linear"], ["zoom"], 1, 1, 3, ["+", 1.4, ["*", 1.6, ["get", "weight"]]], 6, ["+", 3, ["*", 3, ["get", "weight"]]]]
      : ["interpolate", ["linear"], ["zoom"], 1, ["case", ["get", "main"], 6, ["+", 1.6, ["*", 3, ["get", "weight"]]]], 6, ["case", ["get", "main"], 8, ["+", 3.5, ["*", 4, ["get", "weight"]]]]]);
    if (alone()) {
      const end = ["any", ["get", "main"], here] as ExpressionSpecification;
      map.setPaintProperty("dots", "circle-stroke-color", ["case", end, "#ffffff", BRAND.teal]);
      map.setPaintProperty("dots", "circle-stroke-width", ["case", end, 2.5, 0]);
      map.setPaintProperty("dots", "circle-opacity", 1);
      map.setPaintProperty("dots", "circle-radius", ["case", end, 7, 3]);
    }
    if (look.curved || scene.color || scene.ready || !scene.dots.some((d) => d.color)) return;
    // Colours that say how long a train takes. The palest is lost on a light map without a dark rim.
    const rim = ["case", ["get", "main"], "#ffffff", ground === "light" ? BRAND.teal : "#ffffff"] as ExpressionSpecification;
    map.setPaintProperty("dots", "circle-stroke-color", rim);
    map.setPaintProperty("dots", "circle-stroke-width", ["case", ["get", "main"], 1.5, 1]);
  }

  const none = collection<never>([]);
  const takeOff = stage.lay({
    sources: { routes: { type: "geojson", data: none, ...(look.curved && { tolerance: 0.05 }) }, dots: { type: "geojson", data: none } },
    namesFrom: NAMED,
    layers: [
      { id: "routes", type: "line", source: "routes", layout: ROUND, paint: { "line-color": MARKS.route.color } },
      // Under a route that stands by itself.
      { id: "glow", type: "line", source: "routes", layout: ROUND, filter: ["in", "||", ["get", "on"]], paint: { "line-color": MARKS.route.picked, "line-width": 14, "line-opacity": 0 } },
      { id: "glows", type: "circle", source: "dots", filter: ["get", "main"], paint: { "circle-color": MARKS.route.picked, "circle-radius": 17, "circle-opacity": 0, "circle-pitch-alignment": "map" } },
      { id: "lit", type: "line", source: "routes", layout: ROUND, filter: ["in", "||", ["get", "on"]], paint: { "line-color": MARKS.route.picked, "line-width": 3 } },
      { id: "dots", type: "circle", source: "dots", layout: { "circle-sort-key": ["+", ["get", "weight"], ["case", ["get", "main"], 10, 0]] }, paint: { "circle-color": MARKS.route.end, "circle-pitch-alignment": "map" } },
      // The middle of an end of the search.
      { id: "ends", type: "circle", source: "dots", filter: ["get", "main"], paint: { "circle-color": BRAND.teal, "circle-radius": 2.6, "circle-pitch-alignment": "map" } },
    ],
  }, () => { feed(); paint(); });
  function feed(): void {
    map.getSource<GeoJSONSource>("routes")?.setData(lines());
    map.getSource<GeoJSONSource>("dots")?.setData(dots());
  }

  // --- Names ---
  /** A city's airports share one name when the search is for all of them. */
  const called = (place: Place) => (scene.dots.filter((d) => d.main && d.place.city === place.city).length > 1 ? place.city : place.label);
  const words = ({ place, note }: Dot) => endOf(place.id) ?? [called(place), note].filter(Boolean).join(" ");
  function tag(text: string, main: boolean, quiet = false): HTMLElement {
    const element = document.createElement("div");
    element.className = main ? "tag main" : quiet ? "tag faint" : "tag";
    element.setAttribute("aria-hidden", "true");
    element.textContent = text;
    return element;
  }
  function unname(): void {
    for (const { marker } of labels) marker.remove();
    labels = [];
  }
  /** Names wherever one fits without touching another, the ones that matter most first. */
  function name(): void {
    unname();
    // The words at the foot of a phone's start screen are where the names would be.
    if (!moves && phone()) return;
    const open = stage.open();
    // One route by itself has its two ends named, and a few others where there is room for them.
    const roomy = container.clientWidth >= 600;
    const most = alone() ? (roomy && map.getZoom() < NAMED ? 10 : 0) : phone() ? 7 : 18;
    const floor = open.bottom - (phone() ? 32 : 34);
    const taken: [number, number, number, number][] = [];
    const some = lit().length > 0;
    const sorted = scene.dots.filter((d) => !stage.behind(d.place.lon, d.place.lat) && (d.place.id !== hovered || !!endOf(hovered)) && (!some || d.main || isLit(d) || alone())).sort((a, b) => Number(!!b.main) - Number(!!a.main) || Number(alone() && isLit(b)) - Number(alone() && isLit(a)) || b.weight - a.weight);
    const at = (dot: Dot) => map.project([dot.place.lon, dot.place.lat]);
    for (const p of sorted.filter((d) => d.main || (alone() && isLit(d))).map(at)) taken.push([p.x - 6, p.y - 6, p.x + 6, p.y + 6]);
    const cities = new Set<string>();
    for (const dot of sorted) {
      const end = !!dot.main || isLit(dot);
      if (labels.length >= most && !(alone() && end)) break;
      const { x, y } = at(dot);
      if (x < open.left || y < open.top || x > open.right || y > open.bottom || cities.has(endOf(dot.place.id) ?? dot.place.city)) continue;
      const w = words(dot).length * 7.2 + 18;
      const off = alone() && end ? 14 : 10;
      const sides = [["left", x + off, y - 12], ["right", x - off - w, y - 12], ["bottom", x - w / 2, y - 24 - off], ["top", x - w / 2, y + off]] as const;
      // Over an end or under it, its name leaves the route in sight.
      for (const [anchor, left, top] of alone() && end ? [sides[2], sides[3], sides[0], sides[1]] : sides) {
        const box = [left - 3, top - 3, left + w + 3, top + 27] as [number, number, number, number];
        if (left < open.left + 4 || left + w > open.right - 4 || top < open.top + 4 || top + 24 > floor) continue;
        if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
        taken.push(box);
        cities.add(endOf(dot.place.id) ?? dot.place.city);
        labels.push({ id: dot.place.id, marker: new Marker({ element: tag(words(dot), end, alone()), anchor, offset: anchor === "left" ? [off, 0] : anchor === "right" ? [-off, 0] : anchor === "bottom" ? [0, -off] : [0, off] }).setLngLat([dot.place.lon, dot.place.lat]).addTo(map) });
        break;
      }
    }
  }

  // --- Moving ---
  let still = true;
  /** The globe from above a point. */
  const whole = (lon: number, lat: number, most: number) => {
    const { width, height } = stage.open();
    stage.globe(lon, Math.max(-most, Math.min(most, lat)), phone() ? width * (picked.length ? 0.52 : 0.6) : Math.min(width, height) * 0.47);
  };
  /** What is open and where it is reached from. */
  function fitPicked(home: Place, there: Place[]): void {
    const way = there.flatMap((to) => arc(home, to));
    const box = boundsOf(way.map(([lon, lat]) => ({ lat, lon })))!;
    if (box[2] - box[0] < 75 && box[3] - box[1] < 50) return stage.fit(box, phone() ? { all: 40 } : { all: 110 }, look.closest);
    const [lon, lat] = arc(home, there[0]!)[Math.floor(arc(home, there[0]!).length / 2)]!;
    whole(lon, lat, 62);
  }
  /** One route by itself, with room around its ends for their names, and for what else stands on the map. */
  function fitAlone(before: boolean): void {
    const ends = scene.dots.filter((d) => d.main || picked.includes(d.place.id)).map((d) => d.place);
    const way = drawing.filter(({ on }) => on.some((id) => picked.includes(id))).flatMap(({ points }) => points);
    if (!way.length) return;
    const open = stage.open();
    const roomy = open.width >= 500;
    const room = roomy ? { left: 90, right: 110, top: 70, bottom: 90 } : { left: 44, right: 88, top: 44, bottom: 62 };
    // From one result to the next the map stays, when it has the new route well in sight already.
    if (before) {
      const at = ends.map((p) => (stage.behind(p.lon, p.lat) ? null : map.project([p.lon, p.lat])));
      const inside = at.every((p) => p && p.x > open.left + 40 && p.x < open.right - 40 && p.y > open.top + 40 && p.y < open.bottom - 50);
      const [xs, ys] = [at.map((p) => p?.x ?? 0), at.map((p) => p?.y ?? 0)];
      if (inside && Math.max((Math.max(...xs) - Math.min(...xs)) / open.width, (Math.max(...ys) - Math.min(...ys)) / open.height) > 0.4) return name();
    }
    const box = boundsOf(way.map(([lon, lat]) => ({ lat, lon })))!;
    if (box[2] - box[0] < 75 && box[3] - box[1] < 50) return stage.fit(box, room, look.closest);
    // Too far for a flat map: the globe from above the middle of its ends, as large as keeps them all in the open.
    const middle = focus!.ends.map(({ ids }) => ends.find((p) => ids.includes(p.id))).flatMap((p): [number, number][] => (p ? [[p.lon, p.lat]] : []));
    const half = { width: open.width / 2 - Math.max(room.left, room.right), height: open.height / 2 - Math.max(room.top, room.bottom) };
    const { lon, lat, look: large } = globeAround(middle, half, container.clientHeight, Math.max(open.width, open.height) * 0.6);
    stage.globe(lon, lat, large);
  }
  /** Everything, or when that's more than the map can hold, the busiest part around the main places. */
  function fit(before = false): void {
    still = true;
    if (!scene.dots.length) return;
    if (alone()) return fitAlone(before);
    const mains = scene.dots.filter((d) => d.main);
    const home = (mains[0] ?? [...scene.dots].sort((a, b) => b.weight - a.weight)[0]!).place;
    const there = look.curved && !focus?.all ? scene.dots.filter((d) => !d.main && picked.includes(d.place.id)).map((d) => d.place) : [];
    if (there.length) return fitPicked(home, there);
    const near = [...scene.dots].sort((a, b) => Number(!!b.main) - Number(!!a.main) || distance(home, a.place) - distance(home, b.place));
    const box = boundsOf(near.slice(0, Math.max(mains.length || 1, Math.ceil(near.length * 0.9))).map((d) => d.place));
    // The globe itself, when the scene goes round more of it than can be seen at once.
    if (!box || box[2] - box[0] > 75 || box[3] - box[1] > 50) {
      if (mains.length !== 2) return whole(home.lon, home.lat, 48);
      const way = arc(mains[0]!.place, mains[1]!.place);
      return whole(...way[Math.floor(way.length / 2)]!, 62);
    }
    const points: { lat: number; lon: number }[] = [{ lat: box[1], lon: box[0] }, { lat: box[3], lon: box[2] }];
    if (scene.routes.length < 60) for (const line of drawing) points.push(...line.points.map(([lon, lat]) => ({ lat, lon })));
    stage.fit((boundsOf(points) ?? box) as Box, phone() ? { all: 34, bottom: 62 } : { all: 64 }, look.closest);
  }

  // --- Pointing ---
  const HAND = "pointer";
  /** The place under the pointer. Every flight on the map would light up for the airport they all leave from, so that one isn't. */
  const under = (point: { x: number; y: number }): string => {
    if (!map.getLayer("dots")) return "";
    const reach = phone() ? 16 : 8;
    const found = map.queryRenderedFeatures([[point.x - reach, point.y - reach], [point.x + reach, point.y + reach]], { layers: ["dots"] }).filter((f) => !(look.curved && f.properties["main"]));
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
    // Its own name makes way for the one that says it is pointed at.
    const end = endOf(id);
    for (const label of labels) label.marker.getElement().hidden = label.id === id && !end;
    const dot = scene.dots.find((d) => d.place.id === id);
    if (dot && !end && !stage.behind(dot.place.lon, dot.place.lat)) say(words(dot), { lng: dot.place.lon, lat: dot.place.lat });
    paint();
  }
  /** The same from the map, which the list then marks too. */
  function point(id: string): void {
    if (id !== hovered) events.hover?.(id);
    hover(id);
  }
  const listeners = [
    map.on("moveend", name),
    map.on("resize", () => { if (still && moves) fit(); else name(); }),
    map.on("movestart", (event) => {
      if ((event as { originalEvent?: Event }).originalEvent) still = false;
      unname();
    }),
    map.on("mousemove", (event: MapMouseEvent) => {
      const id = under(event.point);
      const on = id ? [] : running(event.point);
      map.getCanvas().style.cursor = id || on.length === 1 ? HAND : "";
      point(id || (on.length === 1 ? on[0]!.id : ""));
      if (on.length) say(on.length < 3 ? on.map((o) => o.name).join(" and ") : `${on[0]!.name} and ${on.length - 1} more`, event.lngLat);
      else if (!id) tip?.remove();
    }),
    map.on("mouseout", () => point("")),
    map.on("click", (event: MapMouseEvent) => {
      const on = running(event.point);
      const id = under(event.point) || (on.length === 1 ? on[0]!.id : "");
      if (id) events.pick(id);
    }),
  ];

  // The light around the globe. The start screen has one of its own, that is there before the map.
  const glow = document.createElement("div");
  glow.className = "halo";
  glow.hidden = true;
  if (look.curved) container.prepend(glow);
  function shine(): void {
    const { left, top, width, height } = stage.open();
    const r = lookOfGlobe(map.getZoom(), map.getCenter().lat, container.clientHeight);
    // Close by there is no edge to see.
    glow.hidden = !moves || r > 2 * Math.max(container.clientWidth, container.clientHeight);
    for (const [name, value] of [["--r", r], ["--x", left + width / 2], ["--y", top + height / 2]] as const) glow.style.setProperty(name, `${Math.round(value)}px`);
  }
  if (look.curved) listeners.push(map.on("move", shine));

  const stopLights = look.curved && !calm() ? drift(stage, () => lights.map((l) => l.points)) : undefined;

  return {
    draw(next, on, along, move = true) {
      // The lines can reach further than the dots, so once they are here the map looks again.
      const moved = next.key !== scene.key || (still && (along !== tracks || next.more !== scene.more));
      moves = move;
      shine();
      scene = next;
      ground = on;
      tracks = along;
      drawing = scene.ready ?? drawn(scene, look.curved, tracks);
      busy = new Map(scene.dots.filter((d) => !d.main).map((d) => [d.place.id, d.weight]));
      hover("");
      feed();
      paint();
      if (moved && move) {
        if (!first) from = undefined;
        first = false;
        show();
      }
      else if (!map.isMoving()) name();
    },
    hover,
    pick(ids, next) {
      if (ids.join() === picked.join() && JSON.stringify(next) === JSON.stringify(focus)) { if (!first) from = undefined; return; }
      const before = alone() && ids.length > 0;
      picked = ids;
      focus = next;
      // A tap leaves what it was on pointed at.
      hover("");
      paint();
      if (look.curved && moves && (picked.length || still)) show(before);
      else if (!map.isMoving()) name();
      // What is opened after that is gone to as ever.
      if (!first) from = undefined;
    },
    fit: () => fit(),
    destroy() {
      for (const listener of listeners) listener.unsubscribe();
      stopLights?.();
      glow.remove();
      unname();
      tip?.remove();
      map.getCanvas().style.cursor = "";
      takeOff();
    },
  };
}
