import type { ChainId } from "./chains.ts";

/**
 * Whether to show a chain's logo beside its name. All off: the site has no permission to use any.
 * To turn one on, first get the chain's permission in writing, note it in NOTICE.md, and put the
 * file at web/public/logos/<id>.svg.
 */
export const LOGOS: Record<ChainId, boolean> = {
  marriott: false,
  hilton: false,
  hyatt: false,
  ihg: false,
  accor: false,
  fourseasons: false,
  rosewood: false,
  auberge: false,
  wyndham: false,
  onehotels: false,
};
