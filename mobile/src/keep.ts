// What someone saved, kept on the phone and nowhere else. The rules are the site's, in web/src/saved.ts.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { File, Paths } from "expo-file-system";
import { Alert } from "react-native";
import { Data, type Hotel } from "../../web/src/data.ts";
import { both, has, kindOf, readSaved, withItem, without, writeSaved, type Item, type Saved } from "../../web/src/saved.ts";
import { findHotels } from "./found.ts";
import type { Ready } from "./source.ts";
import { readWhole, writeWhole, type Slot } from "./whole.ts";

interface Kept extends Slot { file: File }
const slot = (name: string): Kept => {
  const file = new File(Paths.document, name);
  return {
    file,
    read: () => (file.exists ? file.textSync() : null),
    write: (text) => file.write(text),
    // A file object follows what it moves, so this moves one of its own.
    replace: (other) => new File(Paths.document, name).moveSync((other as Kept).file, { overwrite: true }),
  };
};
const [main, spare] = [slot("saved.json"), slot("saved.new.json")];

let list = readWhole(main, spare, readSaved) ?? [];
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const now = () => list;
export const useSaved = () => useSyncExternalStore(subscribe, now);

/** Saves it, or takes it away if it was saved. One that comes with when it was saved goes back to its old place in the list. */
export function toggle(item: Item & { when?: number }): void {
  const next = has(list, item.at) ? without(list, item.at) : withItem(list, { when: Date.now(), ...item });
  try {
    writeWhole(main, spare, writeSaved(next));
  } catch (error) {
    console.warn(error);
    Alert.alert("That couldn't be saved", "Your iPhone may be out of space.");
    return;
  }
  list = next;
  for (const listener of listeners) listener();
}

/**
 * For a list of what is saved: what is taken away stays in it until someone leaves, so that a slip can be undone.
 * It is null until the screen is first looked at, and stands still while it isn't, because every tab is made when the app opens.
 */
export function useKept(): Saved[] | null {
  const saved = useSaved();
  const [kept, setKept] = useState<Saved[] | null>(null);
  const [here, setHere] = useState(false);
  useFocusEffect(useCallback(() => { setKept(now()); setHere(true); return () => setHere(false); }, []));
  return useMemo(() => (kept && here ? both(kept, saved) : kept), [kept, here, saved]);
}

/** The saved hotels as they are in the data now, by address: null for one that is gone from it, and nothing for one that wasn't looked for yet. */
export type Found = Map<string, Hotel | null>;
export function useFound(data: Ready<Data>, items: Saved[]): Found | "failed" {
  const [found, setFound] = useState<Found | "failed">(() => new Map());
  const own = items.filter((s) => kindOf(s.at) === "hotels");
  // Not looked for again when only something else changed.
  const hotels = useMemo(() => own, [own.map((s) => s.at).join()]);
  useEffect(() => {
    if (!(data instanceof Data)) return;
    let gone = false;
    findHotels(hotels, (area) => data.hotelsIn(data.place(area)!)).then((all) => { if (!gone) setFound(new Map(hotels.map(({ at }) => [at, all.get(at) ?? null]))); }, (error: unknown) => { console.warn(error); if (!gone) setFound("failed"); });
    return () => { gone = true; };
  }, [data, hotels]);
  return data === "failed" ? data : found;
}
