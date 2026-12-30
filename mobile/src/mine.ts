// The programs someone uses, picked once and kept on the phone. Pure, so it can be tested without one.
import { CHAINS, type ChainId } from "../../shared/chains.ts";
import { chainName, type Filters } from "../../web/src/filter.ts";

/** What was kept, or null when there is nothing to go by. A program that is no longer here is left out. */
export function readMine(text: string): ChainId[] | null {
  try {
    const kept = JSON.parse(text) as unknown;
    return Array.isArray(kept) ? inOrder(kept) : null;
  } catch {
    return null;
  }
}

export const writeMine = (chains: ChainId[]) => JSON.stringify(chains);

/** In the order the programs always have, and none for all of them, since that is what no filter means. */
export function inOrder(chains: Iterable<unknown>): ChainId[] {
  const has = new Set(chains);
  const some = CHAINS.map((c) => c.id).filter((id) => has.has(id));
  return some.length === CHAINS.length ? [] : some;
}

/** What a place starts with. */
export const yours = (own: ChainId[] | null): Filters => ({ chains: new Set(own ?? []), brands: new Set() });

/** "Marriott Bonvoy, Hilton, and Hyatt" */
export const named = (chains: ChainId[]) => new Intl.ListFormat("en-US").format(chains.map(chainName));

/** What a filter button says: its name, the one thing ticked, or how many. */
export const label = (name: string, ticked: string[]) => (ticked.length > 1 ? `${name}: ${ticked.length}` : (ticked[0] ?? name));

export function programLabel(ticked: Set<ChainId>, own: ChainId[] | null): string {
  const same = !!own && own.length > 1 && own.length === ticked.size && own.every((id) => ticked.has(id));
  return same ? "Your programs" : label("Program", [...ticked].map(chainName));
}
