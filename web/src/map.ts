// The hotels on the map: ordinary buttons over MapLibre, with a numbered one where several would touch.
// This file loads after the page, because the list doesn't need it.
import { Marker } from "maplibre-gl";
import Supercluster from "supercluster";
import type { Hotel } from "./data.ts";
import { CHAINS, chainColor, type ChainId } from "../../shared/chains.ts";
import { boundsOf, type Box, type Ring } from "../../shared/geo.ts";
import { viewOf, type View } from "./stage/camera.ts";
import { MAX_ZOOM, type Stage } from "./stage/stage.ts";
import { getState, WIDEST } from "./store.ts";
import { hotels as countHotels, shortName } from "./text.ts";

declare const __NEXT__: boolean;

/** Pins closer than this many pixels become one numbered pin. */
const RADIUS = 40;
/** A numbered pin with this many hotels or fewer opens as a list. A bigger one zooms in. */
const LISTABLE = 8;
/** The nearest a place is shown from, and a hotel picked in the list, while its neighbourhood is still in view. */
const CLOSEST = 13;
/** How long the map has to be still before the list follows it, in milliseconds. */
const SETTLE = 250;
/** A searched area opened on another shape of screen can leave this much of the map unlisted. */
const NEW_GROUND = 0.4;
/** Room for the name over an open pin. */
const NAME = 58;

export interface PinEvents {
  pick(hotel: Hotel): void;
  group(hotels: Hotel[]): void;
  hover(hotel: Hotel | undefined): void;
  /** The person moved the map, and this is on it now. */
  moved(box: Box): void;
  /** The map moved in from too far out for a list, though nobody moved it. */
  near(): void;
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

export interface Pins {
  setHotels(hotels: Hotel[]): void;
  /** Moves to show a place's hotels, or a part of the world. */
  show(what: Hotel[] | Box, how?: { jump: boolean }): void;
  /** `zoomTo` moves in until the hotel has a pin of its own, within reason. */
  select(hotel: Hotel | undefined, group: Hotel[] | null, zoomTo: boolean, how?: { jump: boolean }): void;
  hover(hotel: Hotel | undefined): void;
  /** Marks the airport that the hotels are near. Only in the new look. */
  around?(airport: Ring | undefined): void;
  destroy(): void;
}

const isBox = (what: Hotel[] | Box): what is Box => typeof what[0] === "number";
const levelOf = (zoom: number) => Math.floor(zoom + 0.3);
/** How far from a numbered pin its hotels can be, in degrees. */
const reach = (level: number) => (360 / (512 * 2 ** level)) * RADIUS * 8;

export function createPins(stage: Stage, events: PinEvents): Pins {
  const { map } = stage;
  const container = map.getContainer();
  const phone = () => getState().phone;
  let gone = false;

  // --- The pins ---
  const clusters = new Supercluster<{ hotel: Hotel }, Mix>({
    radius: RADIUS, extent: 512, maxZoom: MAX_ZOOM + 2,
    map: ({ hotel }) => ({ [hotel.chain]: 1 }),
    reduce: (sum, more) => {
      for (const { id } of CHAINS) if (more[id]) sum[id] = (sum[id] ?? 0) + more[id];
    },
  });
  let any = false;
  let pins = new Map<string, Pin>();
  let level = -1;
  let picked: Hotel | undefined;
  let opened: Hotel[] | null = null;
  let hovered: Hotel | undefined;
  /** The numbered pin under the pointer. */
  let over: Pin | undefined;

  const leaves = (pin: Pin): Hotel[] => (pin.hotel ? [pin.hotel] : clusters.getLeaves(pin.cluster!, Infinity).map((leaf) => leaf.properties.hotel));

  /** Each chain's share of a numbered pin, as a slice of its ring, with a little of the pin's face between them. */
  function ring(mix: Mix, count: number): string {
    let from = 0;
    const own = CHAINS.filter(({ id }) => mix[id]);
    const gap = own.length > 1 ? 1 : 0;
    const slices = own.flatMap(({ id, color }) => {
      const to = from + (mix[id]! / count) * 100;
      const at = [from, from + gap, Math.max(from + gap, to - gap), to].map((v) => `${v.toFixed(1)}%`);
      from = to;
      return [`#fff ${at[0]} ${at[1]}`, `${color} ${at[1]} ${at[2]}`, `#fff ${at[2]} ${at[3]}`];
    });
    return `conic-gradient(${slices.join()})`;
  }

  function makePin(hotel: Hotel | undefined, mix: Mix, count: number, lon: number, lat: number): Pin {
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
    const pin: Pin = { marker: new Marker({ element, subpixelPositioning: false, opacityWhenCovered: "0" }).setLngLat([lon, lat]), element, label, lat, lon, count, ...(hotel && { hotel }) };
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      if (hotel) events.pick(hotel);
      else open(pin);
    });
    // Not a finger, which would leave it marked.
    element.addEventListener("pointerenter", ({ pointerType }) => {
      if (pointerType !== "mouse") return;
      if (hotel) { hover(hotel); events.hover(hotel); } else { over = pin; paint(); }
    });
    element.addEventListener("pointerleave", () => {
      over = undefined;
      hover(undefined);
      events.hover(undefined);
    });
    pin.marker.addTo(map);
    return pin;
  }

  /** A numbered pin was pressed: its hotels as a list, or closer when there are many. */
  function open(pin: Pin): void {
    const inside = leaves(pin);
    // The zoom at which it comes apart. Hotels in one building never do.
    const apart = clusters.getClusterExpansionZoom(pin.cluster!);
    if (pin.count <= LISTABLE || apart > MAX_ZOOM) return events.group(inside.sort((a, b) => a.name.localeCompare(b.name)));
    const view = viewOf(boundsOf(inside)!, size(), cover(), edges(), MAX_ZOOM);
    still = place = null;
    stage.go({ center: view.center, zoom: Math.max(view.zoom, apart) });
    // They chose to look here, so the list comes along.
    if (map.isMoving()) chase = true;
    else follow();
  }

  function refresh(): void {
    level = levelOf(map.getZoom());
    const bounds = map.getBounds();
    const [w, s, e, n] = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
    const [dx, dy] = [(e - w) * 0.15, (n - s) * 0.15];
    const next = new Map<string, Pin>();
    if (any) {
      for (const feature of clusters.getClusters([w - dx, Math.max(-85, s - dy), e + dx, Math.min(85, n + dy)], level)) {
        const [lon, lat] = feature.geometry.coordinates as [number, number];
        const cluster = "cluster_id" in feature.properties ? feature.properties : undefined;
        const hotel = cluster ? undefined : (feature.properties as { hotel: Hotel }).hotel;
        // Not the cluster's id, so that a pin stays the same one when the list changes around it.
        const key = cluster ? `${cluster.point_count} ${lon.toFixed(5)} ${lat.toFixed(5)}` : hotel!.id;
        if (next.has(key)) continue;
        const pin = pins.get(key) ?? makePin(hotel, cluster ?? {}, cluster?.point_count ?? 1, lon, lat);
        if (cluster) pin.cluster = cluster.cluster_id;
        next.set(key, pin);
      }
    }
    for (const [key, pin] of pins) if (next.get(key) !== pin) { pin.marker.remove(); if (over === pin) over = undefined; }
    pins = next;
    paint();
  }

  /** Where a point is on the page. The world goes round, so this is the one nearest the middle. */
  const spot = (lon: number, lat: number) => map.project([lon + Math.round((map.getCenter().lng - lon) / 360) * 360, lat]);

  /** Marks the hovered and the open pin. */
  function paint(): void {
    const lit = hovered ?? (over ? undefined : picked);
    const has = (pin: Pin, hotel: Hotel | undefined) => !!hotel && (pin.hotel ? pin.hotel === hotel : near(pin, hotel) && leaves(pin).includes(hotel));
    const free = stage.open();
    for (const pin of pins.values()) {
      const { element } = pin;
      const shows = has(pin, lit);
      element.classList.toggle("on", shows || pin === over || has(pin, picked) || (!!opened && has(pin, opened[0])));
      element.classList.toggle("lit", shows);
      const tip = shows ? shortName(lit!) : pin === over ? countHotels(pin.count) : "";
      if (!tip) { delete element.dataset["tip"]; continue; }
      element.dataset["tip"] = tip;
      // Slid along when it would go under the list or the card, and below its pin when there is no room above.
      const at = spot(pin.lon, pin.lat);
      const half = Math.min(free.width - 16, tip.length * 7.6 + 26) / 2;
      const x = Math.max(free.left + 8 + half, Math.min(free.right - 8 - half, at.x));
      element.style.setProperty("--shift", `${Math.round(x - at.x)}px`);
      element.style.setProperty("--most", `${Math.round(Math.max(60, free.width - 16))}px`);
      element.classList.toggle("under", at.y - NAME < free.top);
    }
  }
  /** A quick no for pins that can't hold the hotel, so that hovering never walks every cluster. */
  function near(pin: Pin, hotel: Hotel): boolean {
    const far = reach(level);
    return Math.abs(((pin.lon - hotel.lon + 540) % 360) - 180) < far && Math.abs(pin.lat - hotel.lat) < far;
  }

  /** Names beside the pins, wherever one fits without touching another. */
  function placeLabels(): void {
    const free = stage.open();
    const items = [...pins.values()].map((pin) => ({ pin, at: spot(pin.lon, pin.lat) })).filter(({ at }) => at.x > free.left && at.y > free.top && at.x < free.right && at.y < free.bottom);
    const taken = items.map(({ pin, at }) => { const r = pin.hotel ? 11 : pin.count > 99 ? 26 : 20; return [at.x - r, at.y - r, at.x + r, at.y + r]; });
    for (const pin of pins.values()) delete pin.element.dataset["side"];
    const floor = free.bottom - credits();
    const longest = phone() ? 24 : items.length < 7 ? 60 : 36;
    for (const { pin, at } of items) {
      const text = pin.label.textContent;
      if (!pin.hotel || text.length > longest) continue;
      const w = text.length * 7 + 4;
      for (const [side, left, top] of [["right", at.x + 14, at.y - 10], ["left", at.x - 14 - w, at.y - 10], ["top", at.x - w / 2, at.y - 32], ["bottom", at.x - w / 2, at.y + 12]] as const) {
        const box = [left - 2, top, left + w + 2, top + 20] as const;
        if (box[0] < free.left + 6 || box[2] > free.right - 6 || top < free.top + 4 || box[3] > floor) continue;
        if (taken.some((t) => box[0] < t[2]! && box[2] > t[0]! && box[1] < t[3]! && box[3] > t[1]!)) continue;
        taken.push([...box]);
        pin.element.dataset["side"] = side;
        break;
      }
    }
  }

  // --- Moving ---
  const size = () => ({ width: container.clientWidth, height: container.clientHeight });
  const cover = () => { const { width, height } = size(); const o = stage.open(); return { left: o.left, top: o.top, right: width - o.right, bottom: height - o.bottom }; };
  /**
   * How much of the open map the credits cover, from the bottom. Most of them come with the first tiles,
   * after the map has moved, so this counts on as many lines as they need where fonts are wide.
   */
  const credits = () => {
    const box = container.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
    const folded = !!box?.matches(".maplibregl-compact:not(.maplibregl-compact-show)");
    return 12 + Math.max(box?.offsetHeight ?? 0, folded ? 0 : Math.ceil(600 / (stage.open().width - 40) + 0.1) * 18 + 7);
  };
  /** Room around what's shown. On a phone that leaves the lowest pin clear of the credits. */
  const edges = () => {
    const { height } = stage.open();
    if (!phone()) { const edge = Math.min(64, height * 0.14); return { top: edge, left: 56, right: 64, bottom: Math.max(edge, credits() + 16) }; }
    return { top: Math.min(26, height * 0.12), left: 34, right: 34, bottom: Math.min(credits() + 16, height * 0.6) };
  };

  /** Shows the same again after the window changes, until the person has moved the map. */
  let still: (() => void) | null = null;
  /** The same for the place, which an open hotel only stands in for. */
  let place: (() => void) | null = null;
  /** Where the map is on its way to. */
  let aim: View | null = null;
  /** A searched area on its way, to see how much of the map it fills. */
  let asked: Box | null = null;
  /** The move under way is one the list goes with, though the map makes it. */
  let chase = false;
  /** How much of the map was open when the list last followed it. Zero while it doesn't. */
  let listed = 0;
  let timer = 0;

  /** Tells the page what's on the map, once it has been still for a moment. */
  function follow(): void {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const free = stage.open();
      listed = free.width * free.height;
      events.moved(stage.seen());
    }, SETTLE);
  }
  function show(what: Hotel[] | Box, { jump } = { jump: false }): void {
    const box = isBox(what) ? what : boundsOf(what);
    if (!box) return;
    clearTimeout(timer);
    listed = 0;
    const [room, closest] = isBox(what) ? [{ all: 0 }, MAX_ZOOM] as const : [edges(), CLOSEST] as const;
    asked = isBox(what) ? box : null;
    aim = viewOf(box, size(), cover(), room, closest);
    still = place = () => show(what, { jump: true });
    stage.fit(box, room, closest, { jump });
  }
  /** Whether a searched area leaves a good part of the open map unlisted. */
  function short(box: Box): boolean {
    const [a, b] = [spot(box[0], box[3]), spot(box[2], box[1])];
    const free = stage.open();
    const [across, down] = [Math.min(free.right, b.x) - Math.max(free.left, a.x), Math.min(free.bottom, b.y) - Math.max(free.top, a.y)];
    return (Math.max(0, across) * Math.max(0, down)) / (free.width * free.height || 1) < 1 - NEW_GROUND;
  }

  /** Where the hotel's pin is at this zoom. A numbered pin is in the middle of its hotels. */
  function pinAt(hotel: Hotel, zoom: number): [number, number] {
    const at = levelOf(zoom);
    const far = reach(at);
    const shared = clusters.getClusters([hotel.lon - far, Math.max(-85, hotel.lat - far), hotel.lon + far, Math.min(85, hotel.lat + far)], at)
      .find((f) => "cluster_id" in f.properties && clusters.getLeaves(f.properties.cluster_id, Infinity).some((leaf) => leaf.properties.hotel === hotel));
    return shared ? (shared.geometry.coordinates as [number, number]) : [hotel.lon, hotel.lat];
  }
  /** Moves the map if the hotel's pin is covered or near an edge. */
  function reveal(hotel: Hotel, zoomTo: boolean, jump: boolean): void {
    const from = aim?.zoom ?? map.getZoom();
    let zoom = from;
    if (zoomTo) {
      const e = 0.0001;
      const alone = (z: number) => clusters.getClusters([hotel.lon - e, hotel.lat - e, hotel.lon + e, hotel.lat + e], levelOf(z)).some((f) => (f.properties as { hotel?: Hotel }).hotel === hotel);
      while (zoom < CLOSEST && !alone(zoom)) zoom = Math.floor(zoom) + 1;
    }
    const pin = pinAt(hotel, zoom);
    const at = spot(...pin);
    const free = stage.open();
    const outside = at.x < free.left + 40 || at.x > free.right - 40 || at.y < free.top + NAME + 4 || at.y > free.bottom - credits() - 14;
    if (!aim && zoom === from && !outside) return;
    aim = { center: pin, zoom };
    place = null;
    stage.go(aim, { jump });
  }

  let waiting = 0;
  const settle = () => { refresh(); placeLabels(); };
  /** The person has hold of the map. */
  let hand = false;
  /** The window changed, which the map calls a move too. */
  let resized = false;
  const listeners = [
    map.on("movestart", (event) => {
      resized = false;
      hand = !!(event as { originalEvent?: Event }).originalEvent;
      if (hand || !("own" in event)) clearTimeout(timer);
    }),
    map.on("move", () => {
      if (levelOf(map.getZoom()) !== level) refresh();
      else waiting ||= window.setTimeout(() => { waiting = 0; if (!gone) refresh(); }, 120);
    }),
    map.on("moveend", (event) => {
      const own = "own" in event || resized;
      hand = resized = false;
      if (!map.isMoving()) aim = null;
      settle();
      if (!own) { still = place = null; asked = null; }
      const area = !aim && asked;
      if (area) asked = null;
      const free = stage.open();
      // Closing the card or lowering the list uncovers more of the map, and the list has to have that too.
      const more = listed > 0 && free.width * free.height > listed * 1.05;
      if (!own || chase || (area && short(area)) || more) follow();
      else if (!aim && getState().far && stage.seen()[2] - stage.seen()[0] <= WIDEST) queueMicrotask(() => { if (!gone) events.near(); });
      chase = false;
    }),
    // A phone's browser bars come and go, phones turn, and Safari can widen a new page after it has loaded.
    map.on("resize", () => {
      resized = true;
      // After the map is done with it, and would take this for the end of its own move.
      queueMicrotask(() => { if (!gone && !hand) still?.(); });
    }),
  ];

  function hover(hotel: Hotel | undefined): void {
    if (hotel) over = undefined;
    hovered = hotel;
    paint();
  }

  /** The airport in the middle of it all. */
  let middle: { code: string; marker: Marker } | undefined;
  function around(airport: Ring | undefined): void {
    if (middle?.code === airport?.code) return;
    middle?.marker.remove();
    middle = undefined;
    if (!airport) return;
    const element = document.createElement("div");
    element.className = "airport-mark";
    element.dataset["code"] = airport.code;
    element.setAttribute("aria-hidden", "true");
    middle = { code: airport.code, marker: new Marker({ element, opacityWhenCovered: "0" }).setLngLat([airport.lon, airport.lat]).addTo(map) };
  }

  return {
    ...(__NEXT__ && { around }),
    setHotels(list) {
      any = list.length > 0;
      hovered = undefined;
      clusters.load(list.map((hotel) => ({ type: "Feature", properties: { hotel }, geometry: { type: "Point", coordinates: [hotel.lon, hotel.lat] } })));
      settle();
    },
    show,
    select(hotel, group, zoomTo, { jump } = { jump: false }) {
      picked = hotel;
      opened = group;
      hovered = undefined;
      paint();
      const one = hotel ?? group?.[0];
      still = place;
      if (!one) return;
      const bring = (jump: boolean) => reveal(one, !!hotel && zoomTo, jump);
      still = () => bring(true);
      bring(jump);
    },
    hover,
    destroy() {
      gone = true;
      clearTimeout(waiting);
      clearTimeout(timer);
      for (const listener of listeners) listener.unsubscribe();
      middle?.marker.remove();
      for (const pin of pins.values()) pin.marker.remove();
      pins = new Map();
    },
  };
}
