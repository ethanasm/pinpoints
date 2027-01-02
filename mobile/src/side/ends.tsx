// The hotels where a route ends. The new look has one of its own, airport by airport.
import type { ChainId } from "../../../shared/chains.ts";
import { chainName, hotelsOf } from "../../../web/src/filter.ts";
import { nearOf, type Spot } from "../../../web/src/flights/net.ts";
import { HOTEL, hotelsAt, type RoutePage } from "../../../web/src/flights/page.ts";
import { Nearby } from "./rows.tsx";

export interface EndsProps {
  to: Spot;
  page: RoutePage;
  /** The program picked for the whole tab. */
  chain: ChainId | "";
  /** The same, or the several that someone had picked in Explore. Only the new look shows more than one. */
  chains: ChainId[];
  onOpen: (area: string, chain: ChainId | "") => void;
}

export function Ends({ to, chain, onOpen }: EndsProps) {
  const near = hotelsAt(to);
  if (!near) return null;
  const picked = chain && nearOf(near.airport, chain) ? chain : "";
  return <Nearby title={`Hotels near ${to.label}`} near={near.airport.near} chain={picked} button={`See ${picked ? hotelsOf(chainName(picked)) : "hotels"} ${near.where}`} foot={`Counts are hotels within ${HOTEL} miles of the airport.`} onOpen={(one) => onOpen(near.area, one)} />;
}
