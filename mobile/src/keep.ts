// What someone saved, kept on the phone and nowhere else. The rules are the site's, in web/src/saved.ts.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { File, Paths } from "expo-file-system";
import { Alert } from "react-native";
import { Data, type Hotel } from "../../web/src/data.ts";
import { findHotels } from "../../web/src/found.ts";
import { both, has, kindOf, readSaved, withItem, without, writeSaved, type Item, type Saved } from "../../web/src/saved.ts";
import type { Ready } from "./source.ts";
import { readWhole, writeWhole, type Slot } from "./whole.ts";

interface Kept extends Slot { file: File }
const slot = (name: string): Kept => {
  const file = new File(Paths.document, name);
  return {
    file,
    // Not textSync, which throws for a file cut off inside a letter. That is damage, and would never read again.
    read: () => (file.exists ? new TextDecoder().decode(file.bytesSync()) : null),
    write: (text) => file.write(text),
    // A file object follows what it moves, so this moves one of its own.
    replace: (other) => new File(Paths.document, name).moveSync((other as Kept).file, { overwrite: true }),
  };
};
const [main, spare] = [slot("saved.json"), slot("saved.new.json")];

let list: Saved[] = [];
/** What was saved before couldn't be read, so it isn't known, and nothing may be written over it. */
let unread = true;
const listeners = new Set<() => void>();
const tell = () => { for (const listener of listeners) listener(); };
/** Reads it if that hasn't worked yet. False when it still doesn't. */
function load(): boolean {
  if (!unread) return true;
  try {
    list = readWhole(main, spare, readSaved) ?? [];
    unread = false;
  } catch (error) {
    console.warn(error);
  }
  return !unread;
}
load();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const now = () => list;
export const useSaved = () => useSyncExternalStore(subscribe, now);
/** Whether what was saved can't be read right now. The list is empty then, though it may not be. */
export const useUnread = () => useSyncExternalStore(subscribe, () => unread);

/** Tries once more to read what was saved. */
export function lookAgain(): void {
  if (load()) tell();
  else Alert.alert("We still couldn't read it", "Nothing was changed. Close Pinpoints and open it again.");
}

/** Saves it, or takes it away if it was saved. One that comes with when it was saved goes back to its old place in the list. */
export function toggle(item: Item & { when?: number }): void {
  // Goes by what the person saw. What is read only now may have it already, and then it stays.
  const saved = has(list, item.at);
  if (unread) {
    if (!load()) {
      Alert.alert(saved ? "That couldn't be removed" : "That couldn't be saved", "We couldn't read what you saved before, so nothing was changed. Close Pinpoints, open it again and try once more.");
      return;
    }
    tell();
  }
  const next = saved ? without(list, item.at) : withItem(list, { when: Date.now(), ...item });
  try {
    writeWhole(main, spare, writeSaved(next), readSaved);
  } catch (error) {
    console.warn(error);
    Alert.alert(saved ? "That couldn't be removed" : "That couldn't be saved", "Nothing was changed. Try again, and if it keeps happening, your iPhone may be out of space.");
    return;
  }
  list = next;
  tell();
}

/**
 * For a list of what is saved: what is taken away stays in it until someone leaves, so that a slip can be undone.
 * It is null until the screen is first looked at, and stands still while it isn't, because every tab is made when the app opens.
 */
export function useKept(): Saved[] | null {
  const saved = useSaved();
  const [kept, setKept] = useState<Saved[] | null>(null);
  const [here, setHere] = useState(false);
  useFocusEffect(useCallback(() => { if (unread && load()) tell(); setKept(now()); setHere(true); return () => setHere(false); }, []));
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
