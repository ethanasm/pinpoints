// What is kept in this browser, for every button and the list. Nothing is read or written until one of them is drawn.
import { makeKeep, type Keep } from "../keep.ts";
import type { Item } from "../saved.ts";
import { redraw } from "../store.ts";

let keep: Keep | undefined;
export function kept(): Keep {
  if (!keep) {
    keep = makeKeep(() => localStorage, window);
    keep.hear(redraw);
  }
  return keep;
}

/** Said after a tap that couldn't be kept, for as long as it takes to read. */
const READ = 10_000;
let trouble = "";
let clear: ReturnType<typeof setTimeout> | undefined;
export const unkept = () => trouble;
/** Saves it or takes it away, and says so when this browser wouldn't. */
export function press(item: Item & { when?: number }, saved: boolean): void {
  clearTimeout(clear);
  trouble = kept().toggle(item) ? "" : `${item.name} couldn't be ${saved ? "removed" : "saved"}. This browser isn't keeping anything for us, as in some private windows or when it is out of space.`;
  if (trouble) clear = setTimeout(() => { trouble = ""; redraw(); }, READ);
  redraw();
}
