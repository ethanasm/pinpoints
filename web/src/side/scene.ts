// What a map of routes shows, for the site's map and the iPhone app's.
import { chainColor, type ChainId } from "../../../shared/chains.ts";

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
  /** Drawn as a ring, which tells a place from a hotel. */
  ring?: boolean;
  /** Its own colour, in place of the scene's. */
  color?: string;
}

export interface Scene {
  /** Changes when the map should move to show it all. */
  key: string;
  /** Changes when more of it is known, and then the map looks again unless someone has moved it. */
  more?: string;
  /** `on` is what runs there, to light it up while its row is pointed at, or to open it from the map. */
  routes: [from: Place, to: Place, on?: { id: string; name: string }[]][];
  /** More of them that pass a stop of another. They are only drawn where their own track is known. */
  fast?: Scene["routes"];
  dots: Dot[];
  /** Its lines, already worked out, where some curve and others follow a railway. */
  ready?: { points: [lon: number, lat: number][]; on: string[] }[];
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

/** The colour of the dots when a hotel chain is picked. */
export const colored = (chain: ChainId | "") => (chain ? { color: chainColor(chain) } : {});
