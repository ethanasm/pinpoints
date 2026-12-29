import type { ChainId } from "../../shared/chains.ts";
import { LOGOS } from "../../shared/logos.ts";

/** A chain's logo, when its switch in shared/logos.ts is on. Its name always shows beside it. */
export function Logo({ chain }: { chain: ChainId }) {
  if (!LOGOS[chain]) return null;
  return <img class="logo" src={`/logos/${chain}.svg`} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />;
}
