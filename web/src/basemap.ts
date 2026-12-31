// The background map: OpenFreeMap's Positron style in our own colours. "light" and "dark" are for looking at a place, "night" is the globe. Pure.
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { GROUND } from "../../shared/look.ts";

export const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

export type Ground = keyof typeof GROUND;

/** What a layer is painted with. Undefined leaves it as it came. */
function paintOf(layer: LayerSpecification, ground: Ground): Record<string, unknown> | undefined {
  const c = GROUND[ground];
  const { id, type } = layer;
  if (type === "background") return { "background-color": c.land };
  if (type === "fill") {
    const fill: Record<string, string> = { water: c.water, park: c.green, landcover_wood: c.green, landuse_residential: c.built, building: c.building, road_area_pier: c.land };
    if (fill[id]) return { "fill-color": fill[id], ...(id === "landcover_wood" && { "fill-opacity": 0.8 }), ...(id === "building" && ground !== "light" && { "fill-outline-color": c.casing }) };
    // Ice and glaciers would shine on a dark map.
    return ground === "light" ? undefined : { "fill-color": c.built };
  }
  if (type === "line") {
    if (id === "waterway") return { "line-color": c.water };
    // By day the rest is as Positron has it.
    if (ground === "light") return undefined;
    if (id.startsWith("boundary")) return { "line-color": c.border };
    return { "line-color": /casing|dash/.test(id) ? c.casing : c.road };
  }
  if (type === "symbol") return id.includes("shield") || (ground === "light" && !id.startsWith("label_")) ? undefined : { "text-color": c.label, "text-halo-color": c.halo };
  return undefined;
}

/** Changes colours only, and only on layers that are there, so an update to the style can't break it. */
export function recolor(style: StyleSpecification, ground: Ground = "light"): StyleSpecification {
  return { ...style, layers: style.layers.map((layer) => { const paint = paintOf(layer, ground); return (paint ? { ...layer, paint: { ...layer.paint, ...paint } } : layer) as LayerSpecification; }) };
}

/** What shows until the real map arrives, and if it never does: plain ground, so pins still have a place. */
export const blank = (ground: Ground = "light"): StyleSpecification => ({ version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": GROUND[ground].land } }] });
export const BLANK = blank();
