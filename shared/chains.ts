// The seven chains, in the order the site lists them. `id` is what the data files and URLs use.
// `color` marks a chain's pins. The seven were picked together, so that any two can be told apart
// on the map, with the common kinds of colour blindness too. They are not the chains' own colours.
export const CHAINS = [
  { id: "marriott", name: "Marriott Bonvoy", color: "#9c2d13" },
  { id: "hilton", name: "Hilton", color: "#0066ff" },
  { id: "hyatt", name: "Hyatt", color: "#8100a5" },
  { id: "ihg", name: "IHG", color: "#ff6300" },
  { id: "accor", name: "Accor", color: "#137670" },
  { id: "fourseasons", name: "Four Seasons", color: "#2a2b36" },
  { id: "rosewood", name: "Rosewood", color: "#bc7ace" },
] as const;

export type ChainId = (typeof CHAINS)[number]["id"];

export const chainColor = (id: ChainId): string => CHAINS.find((c) => c.id === id)!.color;
