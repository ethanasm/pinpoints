// What the page shows, kept in its address so it can be shared and the back button works.
import { CHAINS, type ChainId } from "../../shared/chains.ts";

export interface View {
  places: string[];
  active: string;
  chains: ChainId[];
  brands: string[];
  hotel: string;
}

export function readView(query: string): View {
  const params = new URLSearchParams(query);
  const list = (name: string) => [...new Set((params.get(name) ?? "").split("~").filter(Boolean))];
  const places = list("in");
  const active = params.get("at") ?? "";
  return { places, active: places.includes(active) ? active : (places[0] ?? ""), chains: list("chain").filter((c): c is ChainId => CHAINS.some((x) => x.id === c)), brands: list("brand"), hotel: params.get("hotel") ?? "" };
}

export function writeView(view: View): string {
  const params = new URLSearchParams();
  if (view.places.length) params.set("in", view.places.join("~"));
  if (view.active && view.active !== view.places[0]) params.set("at", view.active);
  if (view.chains.length) params.set("chain", view.chains.join("~"));
  if (view.brands.length) params.set("brand", view.brands.join("~"));
  if (view.hotel) params.set("hotel", view.hotel);
  // These are safe in a query, and an address people paste should be readable.
  const text = params.toString().replaceAll("%7E", "~").replaceAll("%2F", "/").replaceAll("%3A", ":").replaceAll("%40", "@").replaceAll("%2C", ",");
  return text ? `?${text}` : "/";
}

/** Explore and Saved are only in the new look (tools/site/next.ts). Without it, their addresses are the hotels'. */
export type Side = "explore" | "hotels" | "flights" | "trains" | "saved";
/** The words in an address that say which side it is for. */
const MARKS: [Side, string[]][] = [["explore", ["explore"]], ["flights", ["fly", "airline"]], ["trains", ["train", "rail"]], ["saved", ["saved"]]];
export const sideOf = (query: string): Side => MARKS.find(([, names]) => names.some((name) => new URLSearchParams(query).has(name)))?.[0] ?? "hotels";
