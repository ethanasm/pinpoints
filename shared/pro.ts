// What is free and what needs Pro, for the site and the app. Pure, and nothing asks here until the design of it is
// approved. That has to come before FREE_MAP (worker/src/gate.ts) is on, or the free map would have all of it.
//
// Pro is for combining things in Explore, which finds places to go from somewhere. The Hotels map is free with any number of
// programs, and so is one airline from one airport. Hotels, flights and trains are in open files that anyone can read, so
// this decides what Pinpoints does for someone, and hides nothing.

/** What was asked of the map, as far as it matters here. `explore` in web/src/flights/explore.ts takes the same names. */
export interface Asked {
  /** Where to leave from. A city with several airports is one place. The Hotels map has none, and that is what tells it from Explore. */
  from?: readonly { code: string }[];
  /** Hotel programs. None is all of them, with nothing filtered. */
  chains?: readonly string[];
  alliance?: string | undefined;
  /** The most minutes in the air. */
  most?: number | undefined;
  /** The weather of a month. Picking the month alone filters nothing, so it isn't asked about here. */
  warm?: boolean | undefined;
  dry?: boolean | undefined;
}

export type ProPart = "programs" | "places" | "alliance" | "time" | "weather";

const several = (list: readonly string[] = []) => new Set(list).size > 1;

/** Which parts of it need Pro. None means that it is free. */
export function needsPro({ from, chains, alliance, most, warm, dry }: Asked): ProPart[] {
  const parts: [ProPart, boolean][] = [["programs", !!from?.length && several(chains)], ["places", several(from?.map((place) => place.code))], ["alliance", !!alliance], ["time", most !== undefined], ["weather", !!warm || !!dry]];
  return parts.filter(([, asked]) => asked).map(([part]) => part);
}

/** The same search without what needs Pro. The first place and, in Explore, the first program stay, and so does everything that was free. */
export function freeOf<T extends Asked>(asked: T): T {
  const { alliance: _a, most: _m, warm: _w, dry: _d, ...rest } = asked;
  return { ...rest, ...(asked.from && { from: asked.from.slice(0, 1) }), ...(asked.chains && { chains: needsPro(asked).includes("programs") ? asked.chains.slice(0, 1) : asked.chains }) } as T;
}

/** How many of the real matches someone without Pro sees of a search that needs it. */
export const PREVIEW = 3;

/** What to show of the matches, and how many more Pro would. The matches are always the real ones, counted the same for everyone. */
export function shownOf<T>(matches: readonly T[], asked: Asked, pro: boolean): { shown: readonly T[]; more: number } {
  const shown = pro || !needsPro(asked).length ? matches : matches.slice(0, PREVIEW);
  return { shown, more: matches.length - shown.length };
}
