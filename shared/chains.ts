// The seven chains, in the order the site lists them. `id` is what the data files and URLs use.
export const CHAINS = [
  { id: "marriott", name: "Marriott Bonvoy" },
  { id: "hilton", name: "Hilton" },
  { id: "hyatt", name: "Hyatt" },
  { id: "ihg", name: "IHG" },
  { id: "accor", name: "Accor" },
  { id: "fourseasons", name: "Four Seasons" },
  { id: "rosewood", name: "Rosewood" },
] as const;

export type ChainId = (typeof CHAINS)[number]["id"];
