// One kind of data: read from the phone when it is first needed, kept fresh, and swapped for a
// newer copy only when nobody is looking at it.
import { useSyncExternalStore } from "react";
import type { AppIndex, Kind, Pack } from "../../shared/pack.ts";
import { askSite, fetchNewer, forget, newest } from "./files.ts";

export type Ready<T> = T | "loading" | "failed";

export interface Source<T> {
  use(): Ready<T>;
  /** Reads it, unless that was already done. */
  load(): Promise<void>;
  /** For the start screens, where swapping the data changes nothing that someone is looking at. */
  takeNewer(): void;
}

const MINUTE = 60_000;
/** Each source's own look for something newer. */
const looks: ((index: AppIndex) => Promise<void>)[] = [];
let next = 0;
let checking = false;

/** Looks for newer data, at most every few hours, or sooner when the last try failed. */
export async function refresh(): Promise<void> {
  if (checking || Date.now() < next) return;
  checking = true;
  let failed = false;
  try {
    const index = await askSite();
    // One after another, and one that fails doesn't stop the rest.
    if (index) for (const look of looks) await look(index).catch((error: unknown) => { console.warn(error); failed = true; });
  } catch (error) {
    console.warn(error);
    failed = true;
  }
  checking = false;
  next = Date.now() + (failed ? 10 : 360) * MINUTE;
}

/** `gone` says when what is open is too old to show, so that a newer copy needn't wait. */
export function source<T>(kind: Kind, read: (pack: Pack) => Promise<T>, gone: (value: T) => boolean = () => false): Source<T> {
  let value: Ready<T> = "loading";
  let pack: Pack | undefined;
  let loading: Promise<void> | undefined;
  /** A newer copy, waiting for a moment when nobody is looking. */
  let waiting: Pack | null = null;
  const listeners = new Set<() => void>();
  const set = (to: Ready<T>) => {
    value = to;
    for (const listener of listeners) listener();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };

  async function open(from: Pack): Promise<void> {
    const made = await read(from);
    pack = from;
    set(made);
  }
  async function start(): Promise<void> {
    if (value !== "loading") set("loading");
    try {
      try {
        await open(await newest(kind));
      } catch (error) {
        // A damaged download must not stand in the way of the copy inside the app.
        console.warn(error);
        forget(kind);
        await open(await newest(kind));
      }
    } catch (error) {
      console.warn(error);
      loading = undefined;
      set("failed");
    }
  }

  looks.push(async (index) => {
    // One that is waiting counts, or it would be downloaded again at every look.
    const newer = await fetchNewer(kind, index, waiting ?? pack ?? (await newest(kind)));
    // When it isn't in use yet, reading it later finds the new one by itself.
    if (newer && pack) waiting = newer;
    if (typeof value !== "string" && gone(value as T)) takeNewer();
  });

  function takeNewer(): void {
    if (!waiting) return;
    const newer = waiting;
    waiting = null;
    open(newer).catch(console.warn);
  }

  return {
    use: () => useSyncExternalStore(subscribe, () => value),
    load: () => (loading ??= start()),
    takeNewer,
  };
}
