// How Explore was left on the way to paying, so that coming back without having paid finds it the same. Kept for this tab only.
import type { View as Camera } from "../stage/camera.ts";
import type { Sheet } from "../store.ts";

const KEY = "pinpoints-left";
export interface LeftAt { at: string; top: number; sheet: Sheet; last: string; map?: Camera; uncharged?: boolean }

/** The account page writes the same address in its own way. */
const same = (a: string, b: string) => String(new URLSearchParams(a)) === String(new URLSearchParams(b));
function read(address: string): LeftAt | null {
  try {
    const left = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as LeftAt | null;
    return left && same(left.at, address) ? left : null;
  } catch { return null; }
}
export const keepLeft = (left: LeftAt) => { try { sessionStorage.setItem(KEY, JSON.stringify(left)); } catch { /* Then it opens from its top. */ } };
/** It stays, for Forward and Back once more. That nothing was paid is only said once. */
export function readLeft(address: string): LeftAt | null {
  const left = read(address);
  if (left?.uncharged) { const { uncharged: _, ...rest } = left; keepLeft(rest); }
  return left;
}
export const forgetLeft = () => { try { sessionStorage.removeItem(KEY); } catch { /* There was nothing. */ } };
export const wasLeft = (address: string) => !!read(address);
/** Says there that nothing was paid. False when Explore wasn't left like this, and then someone else has to say it. */
export function sayUncharged(address: string): boolean {
  const left = read(address);
  if (left) keepLeft({ ...left, uncharged: true });
  return !!left;
}
