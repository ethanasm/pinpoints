// What floats over the map, and where the globe is on the start screen, in pixels. style.css draws the same sizes. Pure.
import type { Cover } from "../stage/camera.ts";
import type { Sheet } from "../store.ts";

export interface Size {
  width: number;
  height: number;
  /** Kept clear of a phone's camera, corners and home bar. */
  safe: Cover;
}

const EDGE = 16;
/** The search box at the top of a phone, with the room around it. */
const TOP = 78;
const PEEK = 132;
/** What the start screen says on a phone reaches down to here. */
const WORDS = 384;

declare const __NEXT__: boolean;
/** The same rule as `narrow` in store.ts, for the page that never starts the store. In the new look a tablet held upright is one too. */
export const isPhone = ({ width, height }: Pick<Size, "width" | "height">, next = __NEXT__) => width < 480 || (width < 760 && height > 500) || (next && width < 1000 && height >= 760 && height >= width);

/** The tabs along the bottom of a phone. */
export const navHeight = ({ safe }: Size) => 60 + Math.max(14, safe.bottom);

/** What the map may have to say, over what stands on the sheet. */
const NOTE = 64;

/** What the map says of its own trouble on a phone, over the top of it. On a low one that would leave no map. */
export const noteHeight = ({ height }: Size, said: boolean) => (said && height > 700 ? NOTE + 8 : 0);

/** `over` is the height of what stands on the sheet, such as the player. Half a sheet on a low phone leaves it its place, and the map's note too. */
export function sheetHeight(sheet: Sheet, size: Size, card = false, over = 0): number {
  const most = size.height - navHeight(size) - TOP - size.safe.top;
  if (sheet === "peek") return Math.min(PEEK, most);
  const half = over ? Math.max(PEEK, most - over - NOTE) : most;
  return sheet === "full" ? most : Math.min(half, card ? (size.width >= 760 ? size.height * 0.5 : Math.max(300, Math.min(500, size.height * 0.52))) : Math.max(230, size.height * 0.42));
}

/** The panel's and the card's widths. */
export const widths = ({ width }: Size) => (width >= 1100 ? { panel: 400, card: 372 } : width >= 760 ? { panel: 340, card: 320 } : { panel: 300, card: 280 });

export function coverOf(size: Size, phone: boolean, sheet: Sheet, card: boolean, over = 0): Cover {
  const { safe, height } = size;
  // The map under a full sheet stays as it was under half of one.
  if (phone) return { top: TOP + safe.top, left: 0, right: 0, bottom: navHeight(size) + sheetHeight(sheet === "full" ? "half" : sheet, size, card, over) };
  const { panel, card: wide } = widths(size);
  const short = height <= 500;
  return { top: 0, bottom: 0, left: safe.left + EDGE + panel, right: safe.right + (card && !(short && size.width < 760) ? EDGE + wide : 0) };
}

/** The globe on the start screen: beside the words on a wide screen, and rising from the bottom of a phone. */
export function startGlobe({ width, height }: Size, phone: boolean, words = WORDS): { cover: Cover; radius: number } {
  if (phone) {
    // A little smaller where the words leave less room, but never narrower than the phone.
    const radius = Math.max(width * 0.56, Math.min(width * 0.72, height - words));
    // Its middle is halfway between the cover and the bottom. On a low phone it sinks, to stay below the words.
    return { cover: { top: Math.min(height, Math.max(height * 0.8, 2 * (words + radius) - height)), right: 0, bottom: 0, left: 0 }, radius };
  }
  return { cover: { top: height * 0.04, right: 0, bottom: 0, left: width * 0.47 }, radius: Math.min(height * 0.52, width * 0.34) };
}

/** Where a menu goes: under its button, or higher when there is little room left there. It never leaves the window. */
export function hang(button: { left: number; bottom: number }, menu: { width: number; height: number }, { width, height }: { width: number; height: number }): { left: number; top: number; most: number } {
  const least = 8;
  const under = button.bottom + least;
  const most = Math.round(Math.min(560, Math.max(height - EDGE - under, Math.min(400, height - 2 * least))));
  const top = Math.min(under, height - least - Math.min(menu.height, most));
  return { left: Math.round(Math.max(least, Math.min(button.left, width - least - menu.width))), top: Math.round(Math.max(least, top)), most };
}
