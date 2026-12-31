// Which hotels show, and the counts beside each choice. Pure functions.
import { CHAINS, type ChainId } from "../../shared/chains.ts";
import type { Hotel } from "./data.ts";

export interface Filters {
  chains: Set<ChainId>;
  /** Brand keys: "hyatt/Andaz". */
  brands: Set<string>;
}

export const chainName = (id: ChainId) => CHAINS.find((c) => c.id === id)!.name;
/** Without the word that only makes it longer: "Marriott". */
export const shortChain = (id: ChainId) => chainName(id).replace(" Bonvoy", "");
/** "a Hyatt", "an IHG", "a 1 Hotel". */
export const aChain = (id: ChainId) => `${/^[AI]/.test(chainName(id)) ? "an" : "a"} ${shortChain(id).replace(/ Hotels$/, " Hotel")}`;
/** "3 Hyatt", but "1 Hotels: 3", since "3 1 Hotels" reads as 31. */
export const ofChain = (n: number, id: ChainId) => (/^\d/.test(chainName(id)) ? `${shortChain(id)}: ${n}` : `${n} ${shortChain(id)}`);
/** "No Hyatt hotels", but "There is no 1 Hotel", since "No 1 hotels" reads as the best ones. */
export const noneOf = (name: string) => (/^\d+ /.test(name) ? `There is no ${name.replace(/ Hotels$/, " Hotel")}` : `No ${name.replace(/ Hotels$/, "")} hotels`);
/** "Hyatt hotels", and "1 Hotels" as it is. */
export const hotelsOf = (name: string) => (name.endsWith(" Hotels") ? name : `${name} hotels`);
export const isFiltered = (f: Filters) => f.chains.size > 0 || f.brands.size > 0;

const inChains = (h: Hotel, f: Filters) => !f.chains.size || f.chains.has(h.chain);
export const matches = (h: Hotel, f: Filters) => inChains(h, f) && (!f.brands.size || f.brands.has(h.brandKey));

/** Ticks or unticks a chain. Brands of chains that are no longer ticked go with it. */
export function toggleChain(f: Filters, chain: ChainId): Filters {
  const chains = new Set(f.chains);
  if (!chains.delete(chain)) chains.add(chain);
  return { chains, brands: new Set([...f.brands].filter((b) => !chains.size || chains.has(b.slice(0, b.indexOf("/")) as ChainId))) };
}

export function toggleBrand(f: Filters, brand: string): Filters {
  const brands = new Set(f.brands);
  if (!brands.delete(brand)) brands.add(brand);
  return { chains: f.chains, brands };
}

export interface Choice {
  key: string;
  name: string;
  count: number;
  on: boolean;
}

export function chainChoices(all: Hotel[], f: Filters): Choice[] {
  return CHAINS.map((c) => ({ key: c.id, name: c.name, count: all.filter((h) => h.chain === c.id).length, on: f.chains.has(c.id) }));
}

const plain = (name: string) => name.toLowerCase().replace(/^the /, "");

/** Brands by chain, for the ticked chains or all of them. "Other ..." goes last. */
export function brandChoices(all: Hotel[], f: Filters): { chain: ChainId; choices: Choice[] }[] {
  const counts = new Map<string, number>();
  for (const h of all) if (inChains(h, f)) counts.set(h.brandKey, (counts.get(h.brandKey) ?? 0) + 1);
  for (const key of f.brands) if (!counts.has(key)) counts.set(key, 0);
  return CHAINS.map(({ id }) => ({
    chain: id,
    choices: [...counts]
      .filter(([key]) => key.startsWith(`${id}/`))
      .map(([key, count]) => ({ key, name: key.slice(id.length + 1), count, on: f.brands.has(key) }))
      .sort((a, b) => Number(a.name.startsWith("Other")) - Number(b.name.startsWith("Other")) || plain(a.name).localeCompare(plain(b.name))),
  })).filter((group) => group.choices.length);
}

export function byChain(hotels: Hotel[]): { chain: ChainId; hotels: Hotel[] }[] {
  return CHAINS.map(({ id }) => ({ chain: id, hotels: hotels.filter((h) => h.chain === id) })).filter((g) => g.hotels.length);
}
