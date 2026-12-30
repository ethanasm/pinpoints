// The live map: MapLibre for the ground, and ordinary buttons for the pins. This file loads after
// the page, because MapLibre is most of the download and the list doesn't need it.
import { Map as GlMap, Marker, NavigationControl, setWorkerUrl, type PaddingOptions, type StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import Supercluster from "supercluster";
import { BLANK, recolor, STYLE_URL } from "./basemap.ts";
import { LIFT, lifted } from "./google.tsx";
import type { Hotel } from "./data.ts";
import { CHAINS, chainColor, type ChainId } from "../../shared/chains.ts";
import { boundsOf, holds, type Box } from "../../shared/geo.ts";
import type { Away, MapProblem } from "./store.ts";
import { hotels as countHotels, shortName } from "./text.ts";

setWorkerUrl(workerUrl);

/** Pins closer than this many pixels become one numbered pin. */
const RADIUS = 40;
const MAX_ZOOM = 18;
/** A numbered pin with this many hotels or fewer opens as a list. A bigger one zooms in. */
const LISTABLE = 8;
/** "Search here" is offered once this much of the map is new. */
const NEW_GROUND = 0.4;
/** The widest view that can be searched, in degrees. A wider one would download most of the world. */
const WIDEST = 60;
const STYLE_WAIT = 10_000;
const TILE_WAIT = 15_000;

export interface MapEvents {
  pick(hotel: Hotel): void;
  group(hotels: Hotel[]): void;
  problem(problem: MapProblem): void;
  away(away: Away): void;
}

/** How many hotels of each chain are under a numbered pin. */
type Mix = Partial<Record<ChainId, number>>;

interface Pin {
  marker: Marker;
  element: HTMLButtonElement;
  label: HTMLSpanElement;
  lat: number;
  lon: number;
  /** One hotel, or a cluster and how many it holds. */
  hotel?: Hotel;
  cluster?: number;
  count: number;
}

export interface MapHandle {
  setHotels(hotels: Hotel[]): void;
  /** Moves to show all of these. */
  fit(hotels: Hotel[]): void;
  /** Moves to show this part of the world. */
  show(box: Box): void;
  /** The part on the map now, which becomes the one it is about. */
  here(): Box;
  /** `zoomTo` moves in until the hotel has a pin of its own, within reason. */
  select(hotel: Hotel | undefined, group: Hotel[] | null, zoomTo: boolean): void;
  hover(hotel: Hotel | undefined): void;
  retry(): void;
  destroy(): void;
}

export function createMap(container: HTMLElement, phone: () => boolean, events: MapEvents): MapHandle {
  const map = new GlMap({
    container,
    style: BLANK,
    center: [0, 25],
    zoom: 1,
    maxZoom: MAX_ZOOM,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    // A phone has no room for the hotel credits here. They are under About on every screen.
    attributionControl: phone() ? { compact: true } : { compact: false, customAttribution: "Hotels: All The Places, Overture Maps" },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");

  // --- The ground ---
  let tileSeen = false;
  let timer = 0;
  let gone = false;
  const tilesFailed = () => {
    if (!gone && !tileSeen) events.problem("tiles");
  };
  async function loadGround(): Promise<void> {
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
    if (tileSeen || !event.tile || event.tile.state !== "loaded") return;
    tileSeen = true;
    clearTimeout(timer);
    events.problem("");
  });
  void loadGround();

  // --- The pins ---
  const clusters = new Supercluster<{ hotel: Hotel }, Mix>({
    radius: RADIUS, extent: 512, maxZoom: MAX_ZOOM + 2,
    map: ({ hotel }) => ({ [hotel.chain]: 1 }),
    reduce: (sum, more) => {
      for (const { id } of CHAINS) if (more[id]) sum[id] = (sum[id] ?? 0) + more[id];
    },
  });
  let all: Hotel[] = [];
  let pins = new Map<string, Pin>();
  let level = -1;
  let picked: Hotel | undefined;
  let opened: Hotel[] | null = null;
  let hovered: Hotel | undefined;

  const levelNow = () => Math.floor(map.getZoom() + 0.3);
  const leaves = (pin: Pin): Hotel[] => (pin.hotel ? [pin.hotel] : clusters.getLeaves(pin.cluster!, Infinity).map((leaf) => leaf.properties.hotel));

  /** Each chain's share of a numbered pin, as a slice of its ring. */
  function ring(mix: Mix, count: number): string {
    let from = 0;
    const slices = CHAINS.flatMap(({ id, color }) => {
      if (!mix[id]) return [];
      const to = from + (mix[id] / count) * 100;
      const slice = `${color} ${from.toFixed(1)}% ${to.toFixed(1)}%`;
      from = to;
      return [slice];
    });
    return `conic-gradient(${slices.join()})`;
  }

  function makePin(hotel: Hotel | undefined, cluster: number | undefined, mix: Mix, count: number, lon: number, lat: number): Pin {
    const element = document.createElement("button");
    element.type = "button";
    element.className = hotel ? "pin" : "pin many";
    // The list holds the same hotels in reading order, so the pins stay out of the Tab order.
    element.tabIndex = -1;
    element.setAttribute("aria-label", hotel ? hotel.name : `${countHotels(count)} here`);
    const dot = document.createElement("span");
    dot.className = "dot";
    if (!hotel) dot.textContent = count > 9999 ? `${Math.round(count / 1000)}k` : String(count);
    dot.style.setProperty("--chains", hotel ? chainColor(hotel.chain) : ring(mix, count));
    if (count > 99) dot.classList.add("wide");
    const label = document.createElement("span");
    label.className = "label";
    label.setAttribute("aria-hidden", "true");
    if (hotel) label.textContent = shortName(hotel);
    element.append(dot, label);
    const pin: Pin = { marker: new Marker({ element, subpixelPositioning: false }).setLngLat([lon, lat]), element, label, lat, lon, count, ...(hotel && { hotel }), ...(cluster !== undefined && { cluster }) };
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      if (hotel) return events.pick(hotel);
      const inside = leaves(pin);
      // The zoom at which it comes apart. Hotels in one building never do.
      const apart = clusters.getClusterExpansionZoom(cluster!);
      if (count <= LISTABLE || apart > MAX_ZOOM) return events.group(inside.sort((a, b) => a.name.localeCompare(b.name)));
      const [west, south, east, north] = boundsOf(inside)!;
      const view = map.cameraForBounds([[west, south], [east, north]], { padding: edges(), maxZoom: MAX_ZOOM });
      // The person's own move, which a later resize leaves alone.
      bring = null;
      const { top, bottom } = edges();
      map.easeTo({ center: [(west + east) / 2, (south + north) / 2], zoom: Math.max(view?.zoom ?? 0, apart), offset: [0, (top - bottom) / 2], animate: !calm(), duration: 600 });
    });
    if (hotel) {
      element.addEventListener("mouseenter", () => hover(hotel));
      element.addEventListener("mouseleave", () => hover(undefined));
    }
    pin.marker.addTo(map);
    return pin;
  }

  function refresh(): void {
    level = levelNow();
    const bounds = map.getBounds();
    const [w, s, e, n] = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
    const [dx, dy] = [(e - w) * 0.15, (n - s) * 0.15];
    const next = new Map<string, Pin>();
    if (all.length) {
      for (const feature of clusters.getClusters([w - dx, Math.max(-85, s - dy), e + dx, Math.min(85, n + dy)], level)) {
        const [lon, lat] = feature.geometry.coordinates as [number, number];
        const cluster = "cluster_id" in feature.properties ? feature.properties : undefined;
        const hotel = cluster ? undefined : (feature.properties as { hotel: Hotel }).hotel;
        const key = cluster ? `c${cluster.cluster_id}` : hotel!.id;
        if (!next.has(key)) next.set(key, pins.get(key) ?? makePin(hotel, cluster?.cluster_id, cluster ?? {}, cluster?.point_count ?? 1, lon, lat));
      }
    }
    for (const [key, pin] of pins) if (!next.has(key)) pin.marker.remove();
    pins = next;
    paint();
  }

  /** Marks the hovered and the open pin. */
  function paint(): void {
    const lit = hovered ?? picked;
    const has = (pin: Pin, hotel: Hotel | undefined) => !!hotel && (pin.hotel ? pin.hotel === hotel : near(pin, hotel) && leaves(pin).includes(hotel));
    for (const pin of pins.values()) {
      const shows = has(pin, lit);
      const on = shows || has(pin, picked) || (!!opened && has(pin, opened[0]));
      pin.element.classList.toggle("on", on);
      pin.element.classList.toggle("lit", shows);
      if (shows) pin.element.dataset["tip"] = shortName(lit!);
      else delete pin.element.dataset["tip"];
    }
  }
  /** A quick no for pins that can't hold the hotel, so that hovering never walks every cluster. */
  function near(pin: Pin, hotel: Hotel): boolean {
    const reach = (360 / (512 * 2 ** level)) * RADIUS * 8;
    const apart = Math.abs(((pin.lon - hotel.lon + 540) % 360) - 180);
    return apart < reach && Math.abs(pin.lat - hotel.lat) < reach;
  }

  /** Names beside the pins, wherever one fits without touching another. */
  function placeLabels(): void {
    const { clientWidth: width, clientHeight: height } = container;
    const items = [...pins.values()].map((pin) => ({ pin, at: map.project([pin.lon, pin.lat]) })).filter(({ at }) => at.x > 0 && at.y > 0 && at.x < width && at.y < height);
    const taken = items.map(({ pin, at }) => { const r = pin.hotel ? 12 : pin.count > 99 ? 24 : 19; return [at.x - r, at.y - r, at.x + r, at.y + r]; });
    for (const pin of pins.values()) delete pin.element.dataset["side"];
    const floor = height - (phone() ? credits() : 28);
    const longest = phone() ? 24 : items.length < 7 ? 60 : 34;
    for (const { pin, at } of items) {
      const text = pin.label.textContent;
      if (!pin.hotel || text.length > longest) continue;
      const w = text.length * 7.4 + 16;
      for (const [side, left, top] of [["right", at.x + 13, at.y - 11], ["left", at.x - 13 - w, at.y - 11], ["top", at.x - w / 2, at.y - 35], ["bottom", at.x - w / 2, at.y + 13]] as const) {
        const box = [left, top, left + w, top + 22] as const;
        if (left < 4 || box[2] > width - 4 || top < 4 || box[3] > floor) continue;
        if (taken.some((t) => box[0] < t[2]! && box[2] > t[0]! && box[1] < t[3]! && box[3] > t[1]!)) continue;
        taken.push([...box]);
        pin.element.dataset["side"] = side;
        break;
      }
    }
  }

  let waiting = 0;
  map.on("move", () => {
    if (levelNow() !== level) refresh();
    else if (!waiting) {
      waiting = window.setTimeout(() => {
        waiting = 0;
        if (!gone) refresh();
      }, 120);
    }
  });
  const settle = (own: boolean) => {
    refresh();
    placeLabels();
    checkAway(own);
  };
  map.on("moveend", (event) => settle("own" in event));
  map.on("resize", () => settle(false));

  // --- Away from the place on show ---
  /** What the map showed when it last moved to a place, or the area that was searched. */
  let home: Box | null = null;
  /** The place's hotels, whatever the filters. A searched area has no need of them: it knows all it covers. */
  let homeHotels: Hotel[] | null = null;
  let away: Away = "";
  function bounds(): Box {
    const b = map.getBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  }
  /** `own` is a move nobody asked for with the map itself, such as opening a hotel. It can end or change an offer, not start one. */
  function checkAway(own = false): void {
    let now: Away = "";
    if (home) {
      const { clientWidth: width, clientHeight: height } = container;
      const [a, b] = [map.project([home[0], home[3]]), map.project([home[2], home[1]])];
      // The world repeats sideways, so take the copy of home nearest the middle of the map.
      const world = 512 * 2 ** map.getZoom();
      const shift = Math.round((width / 2 - (a.x + b.x) / 2) / world) * world;
      const across = Math.min(width, b.x + shift) - Math.max(0, a.x + shift);
      const down = Math.min(height, b.y) - Math.max(0, a.y);
      const known = (Math.max(0, across) * Math.max(0, down)) / (width * height || 1);
      const view = bounds();
      const [west, , east] = view;
      // Zooming in beside the place shows no new ground, but none of its hotels either.
      const beside = !!homeHotels && !homeHotels.some((h) => holds(view, h));
      if (known < 1 - NEW_GROUND || beside) now = east - west > WIDEST ? "far" : "near";
    }
    if (now === away || (own && now && !away)) return;
    away = now;
    // Not at once: the page may be in the middle of drawing when it moves the map.
    queueMicrotask(() => {
      if (!gone) events.away(away);
    });
  }

  // --- Moving ---
  /** On a wide screen the hotel's card covers the bottom left corner. */
  const card = () => (phone() ? { left: 0, bottom: 0 } : { left: 404, bottom: 330 });
  /** How far a phone's camera or corners reach into the right of the map, where the zoom buttons keep clear of them too. */
  const inset = () => parseFloat(getComputedStyle(container.querySelector(".maplibregl-ctrl-top-right")!).right) || 0;
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /**
   * How much of a phone's map the credits cover, from the bottom up, with the list's edge below them
   * unless the list is beside the map. They arrive after the map first moves. Until then this counts
   * on two lines wherever one is a close fit, because fonts differ.
   */
  const credits = () => {
    const below = window.matchMedia("(min-width: 480px) and (max-height: 500px)").matches ? 10 : 30;
    const box = container.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
    return below + (box?.offsetHeight || (container.clientWidth < 400 ? 42 : 24));
  };

  /** Room around what's shown. On a phone that leaves the lowest pin clear of the credits. */
  const edges = () => {
    if (!phone()) return { top: 64, left: 64, right: 64 + inset(), bottom: 64 };
    const height = container.clientHeight;
    return { top: Math.min(34, height * 0.12), left: 34, right: 34 + inset(), bottom: Math.min(credits() + 24, height * 0.6) };
  };

  /** A move the map had no room for. It happens once there is some. */
  let unshown: (() => void) | null = null;
  /** The last move to a place, and where the map ended up. */
  let shown: { again: () => void; lng: number; lat: number; zoom: number } | null = null;
  function goTo(box: Box, padding: () => PaddingOptions, maxZoom: number): void {
    unshown = null;
    shown = null;
    home = null;
    const view = map.cameraForBounds([[box[0], box[1]], [box[2], box[3]]], { padding: padding(), maxZoom });
    if (!view) {
      unshown = () => goTo(box, padding, maxZoom);
      return;
    }
    map.jumpTo(view);
    shown = { again: () => goTo(box, padding, maxZoom), ...map.getCenter(), zoom: map.getZoom() };
    home = homeHotels ? bounds() : box;
    checkAway();
  }
  function fit(list: Hotel[]): void {
    const box = boundsOf(list);
    if (!box) return;
    homeHotels = list;
    goTo(box, edges, 13);
  }
  /** Brings the open hotel out from under whatever covers it, unless the person has moved the map since. */
  let bring: (() => void) | null = null;
  map.on("movestart", (event) => {
    if ((event as { originalEvent?: Event }).originalEvent) bring = null;
  });
  /**
   * A phone's browser bars come and go, phones turn, and Safari can widen a new page after it has loaded.
   * Show the open hotel again, or else the place, unless the map has moved since.
   */
  map.on("resize", () => {
    if (unshown) return unshown();
    if (picked) return bring?.();
    const { lng, lat } = map.getCenter();
    if (shown && Math.abs(shown.lng - lng) < 1e-6 && Math.abs(shown.lat - lat) < 1e-6 && Math.abs(shown.zoom - map.getZoom()) < 1e-6) shown.again();
  });

  /** Where the hotel's pin is at this zoom. A numbered pin is in the middle of its hotels. */
  function pinAt(hotel: Hotel, zoom: number): [number, number] {
    const at = Math.floor(zoom + 0.3);
    const reach = (360 / (512 * 2 ** at)) * RADIUS * 8;
    const shared = clusters.getClusters([hotel.lon - reach, Math.max(-85, hotel.lat - reach), hotel.lon + reach, Math.min(85, hotel.lat + reach)], at)
      .find((f) => "cluster_id" in f.properties && clusters.getLeaves(f.properties.cluster_id, Infinity).some((leaf) => leaf.properties.hotel === hotel));
    return shared ? (shared.geometry.coordinates as [number, number]) : [hotel.lon, hotel.lat];
  }

  /** Moves the map if the hotel's pin is covered or near an edge. */
  function reveal(hotel: Hotel, zoomTo: boolean): void {
    let zoom = map.getZoom();
    if (zoomTo) {
      const e = 0.0001;
      const alone = (z: number) => clusters.getClusters([hotel.lon - e, hotel.lat - e, hotel.lon + e, hotel.lat + e], Math.floor(z + 0.3)).some((f) => (f.properties as { hotel?: Hotel }).hotel === hotel);
      // Stop while the neighbourhood is still in view. A shared pin says the hotel's name too.
      while (zoom < 13 && !alone(zoom)) zoom = Math.floor(zoom) + 1;
    }
    const pin = pinAt(hotel, zoom);
    const at = map.project(pin);
    const { clientWidth, clientHeight: height } = container;
    const width = clientWidth - inset();
    const lift = lifted() ? LIFT : 0;
    const covered = at.x < card().left && at.y > height - card().bottom;
    const bottom = lift + (phone() ? credits() : 0);
    // On a phone, the middle of what is left uncovered, with room for the hotel's name above its pin.
    const y = phone() ? Math.max(56, (height - bottom) / 2) : height / 2;
    const outside = at.x < 50 || at.y < (phone() ? 54 : 60) || at.x > width - 50 || at.y > height - bottom - (phone() ? 24 : 50);
    // A low map has the pin beside the card: halfway to the edge, or as near as there is room for. A
    // tall one has it above the card, where a narrow map keeps it nearer the middle, for its name.
    const beside = y > height - card().bottom;
    const x = beside ? Math.min((card().left + width) / 2, width - 24) : (clientWidth + Math.min(card().left, clientWidth / 2)) / 2;
    if (zoom !== map.getZoom() || covered || outside) map.easeTo({ center: pin, zoom, offset: [x - clientWidth / 2, y - height / 2], animate: !calm(), duration: 600 }, { own: true });
  }

  function hover(hotel: Hotel | undefined): void {
    hovered = hotel;
    paint();
  }

  return {
    setHotels(list) {
      all = list;
      hovered = undefined;
      clusters.load(list.map((hotel) => ({ type: "Feature", properties: { hotel }, geometry: { type: "Point", coordinates: [hotel.lon, hotel.lat] } })));
      for (const pin of pins.values()) pin.marker.remove();
      pins = new Map();
      settle(true);
    },
    fit,
    show(box) {
      homeHotels = null;
      goTo(box, () => ({ top: 0, left: 0, right: 0, bottom: 0 }), MAX_ZOOM);
    },
    here() {
      unshown = null;
      shown = null;
      homeHotels = null;
      home = bounds();
      away = "";
      return home;
    },
    select(hotel, group, zoomTo) {
      picked = hotel;
      opened = group;
      hovered = undefined;
      paint();
      bring = hotel ? () => reveal(hotel, zoomTo) : null;
      bring?.();
    },
    hover,
    retry: () => void loadGround(),
    destroy() {
      gone = true;
      clearTimeout(timer);
      clearTimeout(waiting);
      map.remove();
    },
  };
}
