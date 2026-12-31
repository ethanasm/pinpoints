// The one map under the whole site: MapLibre, OpenFreeMap's tiles, and what to do when those don't come. It is a globe from
// far away and a flat map close by. Each side lays its own lines and pins on it and takes them off again. Loaded after the page.
import { AttributionControl, Map as GlMap, setWorkerUrl, type CustomLayerInterface, type LayerSpecification, type SourceSpecification, type StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Box } from "../../../shared/geo.ts";
import { MOTION } from "../../../shared/look.ts";
import { blank, recolor, STYLE_URL, type Ground } from "../basemap.ts";
import { viewOf, zoomOfGlobe, type Cover, type View } from "./camera.ts";

setWorkerUrl(workerUrl);

export const MAX_ZOOM = 18;
const STYLE_WAIT = 10_000;
const TILE_WAIT = 15_000;
/** Below this the ground is round enough that moving the middle turns the globe. */
const ROUND = 4.5;
const RAD = Math.PI / 180;
/** Degrees a second that the globe turns by itself on the start screen, and for how long, in milliseconds. */
const SPIN = 1.6;
const SPIN_FOR = 90_000;
/** Below this open map width on desktop, full attribution wraps into the floating controls and folds into a button. */
const TIGHT_CREDIT = 360;

/** Given to the events of moves that nobody made with the map itself. */
export const OWN = { own: true } as const;

/** Something laid over the background: its sources and layers, bottom first. */
export interface Overlay {
  sources: Record<string, SourceSpecification>;
  layers: (LayerSpecification | CustomLayerInterface)[];
  /** The background's own names start no wider than this zoom while it is there, so that they don't fight with its own. */
  namesFrom?: number;
}

export interface Stage {
  map: GlMap;
  /** Changes the colours of the background. */
  ground(ground: Ground): void;
  /** Tells the map what floats over it. What is on show stays where it is, or follows if the map was on its way there. */
  cover(cover: Cover): void;
  /** Where what's open of the map is, in pixels. */
  open(): { left: number; top: number; right: number; bottom: number; width: number; height: number };
  /** The part of the world in the open part of the map. */
  seen(): Box;
  /** Flies to a view, in the middle of the open part of the map. */
  go(view: View, how?: { ms?: number; jump?: boolean }): void;
  /** Flies to show the whole box. */
  fit(box: Box, room: Parameters<typeof viewOf>[3], closest: number, how?: { ms?: number; jump?: boolean }): void;
  /** The whole globe from above a point, this many pixels from middle to edge. */
  globe(lon: number, lat: number, radius: number, how?: { ms?: number; jump?: boolean; spin?: boolean }): void;
  /** Stops the turning globe. */
  halt(): void;
  /** Lays something over the background. Calling what it returns takes it off. */
  lay(overlay: Overlay, laid?: () => void): () => void;
  /** The credit for the data on top. */
  credit(html: string): void;
  /** Whether a point is on the far side of the globe. */
  behind(lon: number, lat: number): boolean;
  retry(): void;
}

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function openStage(container: HTMLElement, first: { ground: Ground; cover: Cover }, problem: (problem: "" | "tiles") => void): Stage {
  let ground = first.ground;
  let cover = first.cover;
  let base: StyleSpecification | undefined;
  const overlays = new Set<Overlay & { laid?: () => void }>();

  const withGlobe = (style: StyleSpecification): StyleSpecification => ({ ...style, projection: { type: "globe" }, sky: { "atmosphere-blend": 0 } });
  const map = new GlMap({
    container, style: withGlobe(blank(ground)), center: [-22, 20], zoom: 1.5, maxZoom: MAX_ZOOM, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false,
    canvasContextAttributes: { antialias: true },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // The list says all that the map does, so the map stays out of the way of the Tab key.
  map.getCanvas().tabIndex = -1;
  map.setPadding(cover);
  // MapLibre takes no notice of the first size it is told, though the page can have changed since it began.
  const sized = new ResizeObserver(() => {
    sized.disconnect();
    const { clientWidth, clientHeight } = map.getCanvas();
    if (clientWidth !== container.clientWidth || clientHeight !== container.clientHeight) map.resize();
  });
  sized.observe(container);

  // --- The background ---
  let tileSeen = false;
  let timer = 0;
  /** Whether the background can be laid on. Not while a new one is on its way in. */
  let styled = false;
  /** The colours the background on the map came in. */
  let painted = ground;
  const tilesFailed = () => { if (!tileSeen) problem("tiles"); };
  async function load(): Promise<void> {
    tileSeen = false;
    clearTimeout(timer);
    try {
      const response = await fetch(STYLE_URL, { signal: AbortSignal.timeout(STYLE_WAIT) });
      if (!response.ok) throw new Error(String(response.status));
      base = (await response.json()) as StyleSpecification;
      styled = false;
      painted = ground;
      map.setStyle(withGlobe(recolor(base, ground)), { diff: false });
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
    // What the sides lay on top comes from a source too, but not one that has to be fetched.
    if (tileSeen || !event.tile || event.tile.state !== "loaded" || event.source?.type === "geojson") return;
    tileSeen = true;
    clearTimeout(timer);
    problem("");
  });

  /** Only the colours change, so nothing is loaded again and they fade over. */
  function repaint(): void {
    if (!styled || painted === ground) return;
    const [before, after] = [painted, ground].map((g) => (base && map.getLayer("water") ? recolor(base, g) : blank(g)).layers);
    painted = ground;
    after!.forEach((layer, i) => {
      const [was, now] = [(before![i]!.paint ?? {}) as Record<string, unknown>, (layer.paint ?? {}) as Record<string, unknown>];
      if (map.getLayer(layer.id)) for (const name of new Set([...Object.keys(was), ...Object.keys(now)])) if (was[name] !== now[name]) map.setPaintProperty(layer.id, name as "background-color", now[name] as string);
    });
  }

  // --- What is laid on top ---
  const names = () => Math.max(0, ...[...overlays].map((o) => o.namesFrom ?? 0));
  function rename(): void {
    for (const layer of base?.layers ?? []) if (layer.type === "symbol" && map.getLayer(layer.id)) map.setLayerZoomRange(layer.id, Math.max(names(), layer.minzoom ?? 0), layer.maxzoom ?? 24);
  }
  function put(overlay: Overlay & { laid?: () => void }): void {
    for (const [id, source] of Object.entries(overlay.sources)) if (!map.getSource(id)) map.addSource(id, source);
    for (const layer of overlay.layers) if (!map.getLayer(layer.id)) map.addLayer(layer);
    overlay.laid?.();
  }
  // A new background clears what was on it.
  map.on("style.load", () => {
    styled = true;
    repaint();
    for (const overlay of overlays) put(overlay);
    rename();
  });

  // --- Moving ---
  /** Where the map is on its way to. */
  let going: { again: () => void } | null = null;
  let spinning = 0;
  /** Waits for the globe to be there before it turns. */
  let landing: { unsubscribe(): void } | undefined;
  const halt = () => { cancelAnimationFrame(spinning); spinning = 0; landing?.unsubscribe(); landing = undefined; };
  map.on("moveend", () => { going = null; });
  map.on("movestart", (event) => { if ((event as { originalEvent?: Event }).originalEvent) { going = null; halt(); } });
  for (const kind of ["mousedown", "touchstart", "wheel"] as const) map.on(kind, halt);

  function spin(): void {
    const start = performance.now();
    let last = start;
    let slow = 0;
    const turn = (now: number) => {
      // Not worth it on a computer that can't keep up.
      if (now - last > 60 && !document.hidden) slow++;
      if (now - start > SPIN_FOR || slow > 12) return;
      const { lng, lat } = map.getCenter();
      if (!document.hidden) map.jumpTo({ center: [lng + (SPIN * Math.min(100, now - last)) / 1000, lat] }, OWN);
      last = now;
      spinning = requestAnimationFrame(turn);
    };
    spinning = requestAnimationFrame(turn);
  }

  function go(view: View, { ms, jump = false }: { ms?: number; jump?: boolean } = {}): void {
    halt();
    const to = { center: view.center, zoom: view.zoom, padding: cover };
    if (jump || calm()) { going = null; map.jumpTo(to, OWN); return; }
    const far = Math.abs(map.getZoom() - view.zoom) > 2.5;
    const time = ms ?? (far ? 1500 : 700);
    if (far) map.flyTo({ ...to, duration: time, curve: 1.3 }, OWN);
    else map.easeTo({ ...to, duration: time }, OWN);
    going = { again: () => go(view, { ms: MOTION.slide * 2 }) };
  }
  const size = () => ({ width: container.clientWidth, height: container.clientHeight });
  function fit(box: Box, room: Parameters<typeof viewOf>[3], closest: number, how: { ms?: number; jump?: boolean } = {}): void {
    go(viewOf(box, size(), cover, room, closest), how);
    // What covers the map can change on the way, and then there is another best view.
    if (going) going = { again: () => fit(box, room, closest, { ms: MOTION.slide * 2 }) };
  }
  const open = () => {
    const { width, height } = size();
    return { left: cover.left, top: cover.top, right: width - cover.right, bottom: height - cover.bottom, width: Math.max(0, width - cover.left - cover.right), height: Math.max(0, height - cover.top - cover.bottom) };
  };

  void load();
  let credits: AttributionControl | undefined;
  let creditHtml = "";
  let creditMode: "full" | "compact" | "folded" | "" = "";
  let creditOpened = false;
  const foldCredits = () => {
    if (creditMode !== "folded" || creditOpened) return;
    const el = container.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
    if (!el) return;
    el.classList.remove("maplibregl-compact-show");
    el.removeAttribute("open");
  };
  const syncCredits = (force = false) => {
    const mode: "full" | "compact" | "folded" = container.clientWidth < 760 ? "compact" : open().width < TIGHT_CREDIT ? "folded" : "full";
    if (!force && mode === creditMode && credits) {
      foldCredits();
      return;
    }
    if (credits) map.removeControl(credits);
    creditMode = mode;
    creditOpened = false;
    credits = new AttributionControl({ compact: mode !== "full", ...(creditHtml && { customAttribution: creditHtml }) });
    map.addControl(credits, "bottom-right");
    if (mode === "folded") {
      foldCredits();
      container.querySelector(".maplibregl-ctrl-attrib-button")?.addEventListener("click", () => {
        creditOpened = !!container.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show");
      });
    }
  };
  map.on("resize", () => queueMicrotask(() => { if (credits) syncCredits(); }));
  map.on("movestart", () => { creditOpened = false; });
  map.on("styledata", () => queueMicrotask(foldCredits));
  map.on("sourcedata", () => queueMicrotask(foldCredits));
  return {
    map, go, fit, open, halt,
    ground(next) {
      if (next === ground) return;
      ground = next;
      repaint();
    },
    cover(next) {
      if ((["top", "right", "bottom", "left"] as const).every((k) => next[k] === cover[k])) return;
      cover = next;
      if (credits) syncCredits();
      if (going) return going.again();
      if (map.getZoom() < ROUND) {
        if (calm()) map.jumpTo({ padding: cover }, OWN);
        else map.easeTo({ padding: cover, duration: MOTION.slide }, OWN);
        return;
      }
      // Nothing moves: only the point that counts as the middle does.
      const o = open();
      map.jumpTo({ center: map.unproject([o.left + o.width / 2, o.top + o.height / 2]), padding: cover }, OWN);
    },
    seen() {
      const o = open();
      const spots = [0, 0.5, 1].flatMap((x) => [0, 0.5, 1].map((y) => map.unproject([o.left + o.width * x, o.top + o.height * y])));
      const middle = map.getCenter().lng;
      const lons = spots.map((p) => middle + ((((p.lng - middle + 180) % 360) + 360) % 360) - 180);
      const lats = spots.map((p) => p.lat);
      return [Math.min(...lons), Math.max(-85, Math.min(...lats)), Math.max(...lons), Math.min(85, Math.max(...lats))];
    },
    globe(lon, lat, radius, { spin: turns = false, ...how } = {}) {
      go({ center: [lon, lat], zoom: zoomOfGlobe(radius, lat, container.clientHeight) }, how);
      if (!turns || calm()) return;
      if (going) landing = map.on("moveend", () => { if (going) return; halt(); spin(); });
      else spin();
    },
    lay(overlay, laid) {
      const own = { ...overlay, ...(laid && { laid }) };
      overlays.add(own);
      if (styled) { put(own); rename(); }
      return () => {
        overlays.delete(own);
        for (const layer of own.layers) if (map.getLayer(layer.id)) map.removeLayer(layer.id);
        for (const id of Object.keys(own.sources)) if (map.getSource(id)) map.removeSource(id);
        rename();
      };
    },
    credit(html) {
      creditHtml = html;
      syncCredits(true);
    },
    behind(lon, lat) {
      const { lng, lat: up } = map.getCenter();
      const [a, b, across] = [lat * RAD, up * RAD, (lon - lng) * RAD];
      const radius = (512 * 2 ** map.getZoom()) / (2 * Math.PI) / Math.cos(b);
      // MapLibre looks from one and a half times the map's height above the middle.
      return Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(across) < radius / (radius + 1.5 * container.clientHeight);
    },
    retry: () => void load(),
  };
}
