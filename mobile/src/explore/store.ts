// What the Explore screens share. What one shows is in its address, written as on the site.
import { useSyncExternalStore } from "react";
import type { Unit } from "../../../web/src/explore/page.ts";
import { readExplore, writeExplore, type View } from "../../../web/src/explore/view.ts";

export const HINT = "City or airport";

/** Everyone in the app has all of Explore: a build that asks people to pay lets nobody in who hasn't (src/pay/). */
export const PRO = true;

export const viewOf = (at: string | undefined): View => readExplore(at ?? "");
export const showing = (view: View) => ({ pathname: "/explore/show" as const, params: { at: writeExplore(view) } });

/** °F where people use it, until someone picks the other. */
let unit: Unit = /-(US|LR|KY|BS|BZ|PW|FM|MH)\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? "F" : "C";
const told = new Set<() => void>();
export const setUnit = (to: Unit) => { unit = to; told.forEach((tell) => tell()); };
export const useUnit = () => useSyncExternalStore((tell) => { told.add(tell); return () => void told.delete(tell); }, () => unit);
