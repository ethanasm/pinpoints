// The places on the start screen. Each has a still map in web/public/places/, drawn by
// `npm run thumbs` at exactly this position, so its hotels land in the right spots.
import type { ChainId } from "./chains.ts";

export interface Featured {
  id: string;
  lat: number;
  lon: number;
  zoom: number;
}

/** The size the stills are drawn at, in CSS pixels. */
export const STILL = { width: 326, height: 202 };

export const FEATURED: Featured[] = [
  { id: "tuscany-it", lat: 43.4, lon: 11.0, zoom: 6.4 },
  { id: "los-cabos-mx-bcs", lat: 22.99, lon: -109.8, zoom: 8.9 },
  { id: "hawaii-island-us-hi", lat: 19.6, lon: -155.5, zoom: 6.8 },
  { id: "maui-us-hi", lat: 20.8, lon: -156.4, zoom: 8.1 },
  { id: "napa-valley", lat: 38.37, lon: -122.35, zoom: 8.7 },
  { id: "vienna-at-9", lat: 48.205, lon: 16.375, zoom: 9.9 },
];

/** A featured place as the page gets it: its name, its count and where its dots go, in percent. */
export interface FeaturedPlace {
  id: string;
  name: string;
  count: number;
  dots: [left: number, top: number, chain: ChainId][];
}

const x = (lon: number) => (lon + 180) / 360;
const y = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

/** Where a position falls on the still, in percent. Null when it is off the picture. */
export function onStill(view: Featured, lat: number, lon: number): [number, number] | null {
  const world = 512 * 2 ** view.zoom;
  const left = 50 + ((x(lon) - x(view.lon)) * world * 100) / STILL.width;
  const top = 50 + ((y(lat) - y(view.lat)) * world * 100) / STILL.height;
  // Keep dots whole: one at the very edge would be cut in half.
  if (left < 2 || left > 98 || top < 3 || top > 97) return null;
  return [Math.round(left), Math.round(top)];
}

/** The stills on the Flights start screen: an airport's or an airline's routes. */
export const FLIGHT_STILLS: (Featured & { from: string; airline: string })[] = [
  { id: "fly-sfo", from: "SFO", airline: "", lat: 40, lon: -104, zoom: 1.75 },
  { id: "fly-united", from: "", airline: "UAL", lat: 34, lon: -88, zoom: 0.95 },
  { id: "fly-lhr", from: "LHR", airline: "", lat: 45, lon: 12, zoom: 1.9 },
  { id: "fly-lufthansa", from: "", airline: "DLH", lat: 40, lon: 10, zoom: 1.2 },
  { id: "fly-hnd", from: "HND", airline: "", lat: 30, lon: 130, zoom: 2 },
  { id: "fly-sin", from: "SIN", airline: "", lat: 10, lon: 105, zoom: 1.7 },
];

/** The stills on the Trains start screen: a town's or a railway's trains. */
export const TRAIN_STILLS: (Featured & { from: string; company: string })[] = [
  { id: "train-paris", from: "paris-fr", company: "", lat: 47.2, lon: 4.4, zoom: 3.6 },
  { id: "train-amtrak", from: "", company: "amtrak", lat: 38.5, lon: -97, zoom: 2.35 },
  { id: "train-milan", from: "milan-it", company: "", lat: 44.2, lon: 11, zoom: 4.1 },
  { id: "train-db", from: "", company: "deutsche-bahn", lat: 50.6, lon: 9.6, zoom: 4.2 },
  { id: "train-new-york", from: "new-york-us", company: "", lat: 39.4, lon: -80, zoom: 3.3 },
  { id: "train-korail", from: "", company: "korail", lat: 36.1, lon: 127.9, zoom: 5.1 },
];

/** Where a position falls on a still, in its pixels, even when that is off the picture. */
export function pixelOn(view: Featured, lat: number, lon: number): [number, number] {
  const world = 512 * 2 ** view.zoom;
  return [Math.round(10 * (STILL.width / 2 + (x(lon) - x(view.lon)) * world)) / 10, Math.round(10 * (STILL.height / 2 + (y(lat) - y(view.lat)) * world)) / 10];
}
