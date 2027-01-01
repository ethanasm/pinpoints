// The ten chains, in the order the site lists them. `id` is what the data files and URLs use.
// `color` marks a chain's pins, and is picked in look.ts.
// Add a new chain at the end, since the counts near airports and stations go by this order, and raise FORMAT in pack.ts.
import { CHAIN } from "./look.ts";

export const CHAINS = [
  { id: "marriott", name: "Marriott Bonvoy", color: CHAIN.marriott },
  { id: "hilton", name: "Hilton", color: CHAIN.hilton },
  { id: "hyatt", name: "Hyatt", color: CHAIN.hyatt },
  { id: "ihg", name: "IHG", color: CHAIN.ihg },
  { id: "accor", name: "Accor", color: CHAIN.accor },
  { id: "fourseasons", name: "Four Seasons", color: CHAIN.fourseasons },
  { id: "rosewood", name: "Rosewood", color: CHAIN.rosewood },
  { id: "auberge", name: "Auberge Collection", color: CHAIN.auberge },
  { id: "wyndham", name: "Wyndham", color: CHAIN.wyndham },
  { id: "onehotels", name: "1 Hotels", color: CHAIN.onehotels },
] as const;

export type ChainId = (typeof CHAINS)[number]["id"];

export const chainColor = (id: ChainId): string => CHAINS.find((c) => c.id === id)!.color;
