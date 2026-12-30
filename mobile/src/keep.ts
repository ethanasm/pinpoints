// What someone saved, kept on the phone and nowhere else. The rules are the site's, in web/src/saved.ts.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { File, Paths } from "expo-file-system";
import { Alert } from "react-native";
import { Data, type Hotel } from "../../web/src/data.ts";
import { both, has, kindOf, readSaved, withItem, without, writeSaved, type Item, type Saved } from "../../web/src/saved.ts";
import { findHotels } from "./found.ts";
import type { Ready } from "./source.ts";

const file = () => new File(Paths.document, "saved.json");
/** Written first, since writing isn't all or nothing. If the app stops half way, one of the two is whole. */
const spare = () => new File(Paths.document, "saved.new.json");

function read(from: File): Saved[] | null {
  try {
    return from.exists ? readSaved(from.textSync()) : null;
  } catch (error) {
    console.warn(error);
    return null;
  }
}
function write(list: Saved[]): void {
  const text = writeSaved(list);
  spare().write(text);
  file().write(text);
}

let list = read(file()) ?? read(spare()) ?? [];
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const now = () => list;
export const useSaved = () => useSyncExternalStore(subscribe, now);

/** Saves it, or takes it away if it was saved. One that was saved before keeps its place in the list. */
export function toggle(item: Item & { when?: number }): void {
  const next = has(list, item.at) ? without(list, item.at) : withItem(list, { when: Date.now(), ...item });
  try {
    write(next);
  } catch (error) {
    console.warn(error);
    Alert.alert("That couldn't be saved", "Your iPhone may be out of space.");
    return;
  }
  list = next;
  for (const listener of listeners) listener();
}

/** For a list of what is saved: what is taken away stays in it until someone leaves, so that a slip can be undone. */
export function useKept(): Saved[] {
  const saved = useSaved();
  const [kept, setKept] = useState(saved);
  useFocusEffect(useCallback(() => setKept(now()), []));
  return useMemo(() => both(kept, saved), [kept, saved]);
}

/** The saved hotels as they are in the data now, by address. One that is gone from it isn't here. */
export function useFound(data: Ready<Data>, items: Saved[]): Ready<Map<string, Hotel>> {
  const [found, setFound] = useState<Ready<Map<string, Hotel>>>("loading");
  const hotels = useMemo(() => items.filter((s) => kindOf(s.at) === "hotels"), [items]);
  useEffect(() => {
    if (!(data instanceof Data)) return;
    let gone = false;
    findHotels(hotels, (area) => data.hotelsIn(data.place(area)!)).then((all) => { if (!gone) setFound(all); }, (error: unknown) => { console.warn(error); if (!gone) setFound("failed"); });
    return () => { gone = true; };
  }, [data, hotels]);
  return data === "failed" ? data : found;
}
