// The background map: OpenFreeMap's Positron style, warmed up to match the page.
import type { StyleSpecification } from "maplibre-gl";

export const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

const LAND = "#F3F1ED";
const WATER = "#BFD9E8";
const GREEN = "#DDE8D3";

const FILL: Record<string, string> = {
  water: WATER,
  park: GREEN,
  landcover_wood: GREEN,
  landuse_residential: "#ECE9E3",
  building: "#E6E2DB",
  road_area_pier: LAND,
};

/** Changes colours only, and only on layers that are there, so an update to the style can't break it. */
export function recolor(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      if (layer.type === "background") return { ...layer, paint: { ...layer.paint, "background-color": LAND } };
      if (layer.type === "fill" && FILL[layer.id]) return { ...layer, paint: { ...layer.paint, "fill-color": FILL[layer.id]!, ...(layer.id === "landcover_wood" && { "fill-opacity": 0.8 }) } };
      if (layer.type === "line" && layer.id === "waterway") return { ...layer, paint: { ...layer.paint, "line-color": WATER } };
      if (layer.type === "symbol" && layer.id.startsWith("label_")) return { ...layer, paint: { ...layer.paint, "text-color": "#5F6B7A" } };
      return layer;
    }),
  };
}

/** What shows until the real map arrives, and if it never does: plain ground, so pins still have a place. */
export const BLANK: StyleSpecification = { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": LAND } }] };
