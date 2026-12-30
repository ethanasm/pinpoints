// When to ask the phone where it is, and what to make of the answer. Pure: where.ts gives it the phone.
import type { Point } from "../../shared/geo.ts";

export interface Fix extends Point {
  /** Meters. */
  accuracy: number | null;
  /** When it was measured, in milliseconds. */
  at: number;
}

export interface Phone {
  on(): Promise<boolean>;
  /** Whether the app may know. `ask` is false once only Settings can change it. */
  allowed(): Promise<{ yes: boolean; ask: boolean }>;
  /** The same, after showing Apple's question if it wasn't answered yet. */
  request(): Promise<{ yes: boolean; ask: boolean }>;
  last(maxAge: number, accuracy?: number): Promise<Fix | null>;
  current(): Promise<Fix>;
  now(): number;
}

export type Where =
  | { state: "looking" | "off" | "failed" }
  | { state: "refused"; ask: boolean }
  /** `rough` when the phone only gives the part of town, which people can choose, and `old` when they may have moved. */
  | { state: "here"; at: Point; rough: boolean; old: boolean };

export const MINUTE = 60_000;
/** Above this many meters it is a part of town, not a place. */
const ROUGH = 1500;

/**
 * "first" and "again" follow a tap, so they may bring up Apple's question. "renew" doesn't, so it never may:
 * someone who chose "Allow Once" would be asked out of the blue.
 */
export async function look(phone: Phone, how: "first" | "again" | "renew"): Promise<Where> {
  const here = ({ lat, lon, accuracy, at }: Fix): Where => ({ state: "here", at: { lat, lon }, rough: (accuracy ?? 0) > ROUGH, old: phone.now() - at > 5 * MINUTE });
  try {
    if (!(await phone.on())) return { state: "off" };
    const { yes, ask } = await (how === "renew" ? phone.allowed() : phone.request());
    if (!yes) return { state: "refused", ask };
    const last = how === "again" ? null : await phone.last(2 * MINUTE, 200);
    if (last) return here(last);
    try {
      return here(await phone.current());
    } catch (error) {
      console.warn(error);
      // Indoors or on a plane, where it was a while ago is better than nothing.
      const before = await phone.last(60 * MINUTE);
      return before ? here(before) : { state: "failed" };
    }
  } catch (error) {
    console.warn(error);
    return { state: "failed" };
  }
}

/** What to show after another look. A position that can't be renewed is still about right, so it stays. */
export const keep = (was: Where, found: Where): Where => (was.state === "here" && found.state !== "here" ? { ...was, old: true } : found);

/** Whether to look again without a tap: back from Settings, or after a while. */
export const renews = (was: Where, since: number, now: number) => since > 0 && (was.state !== "here" || now - since > 10 * MINUTE);
