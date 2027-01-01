// What someone saved, kept in this browser and nowhere else. The rules are saved.ts's, the same as the app's.
// Nothing shows it yet: the site gets its Saved once the design is approved, and the privacy policy says so first.
import { has, readSaved, withItem, without, writeSaved, type Item, type Saved } from "./saved.ts";

const KEY = "saved";

export interface Keep {
  /** Newest first. The same array until something changes. */
  list(): Saved[];
  /** False when this browser won't keep anything, as some don't in a private window. */
  works(): boolean;
  /** Saves it, or takes it away if it was saved. False when that couldn't be kept, and then nothing has changed. */
  toggle(item: Item & { when?: number }): boolean;
  /** Calls back after every change, one made in another tab too. */
  hear(listener: () => void): () => void;
}

/** `shelf` is asked for each time, because only reaching for `localStorage` throws where it is blocked. */
export function makeKeep(shelf: () => Pick<Storage, "getItem" | "setItem" | "removeItem">, tabs: EventTarget, now = Date.now): Keep {
  let text: string | null = null;
  let list: Saved[] = [];
  const listeners = new Set<() => void>();
  /** Another tab may have changed it since, and one in the background isn't always told. */
  const read = () => {
    const fresh = shelf().getItem(KEY);
    if (fresh !== text) [text, list] = [fresh, (fresh && readSaved(fresh)) || []];
  };
  const tell = () => { for (const listener of listeners) listener(); };
  const attempt = (what: () => void) => { try { what(); return true; } catch (error) { console.warn(error); return false; } };
  attempt(read);
  tabs.addEventListener("storage", (event) => {
    const { key } = event as StorageEvent;
    // Null is for everything cleared at once.
    if ((key === KEY || key === null) && attempt(read)) tell();
  });
  return {
    list: () => list,
    works: () => attempt(() => { shelf().setItem(`${KEY}.try`, "1"); shelf().removeItem(`${KEY}.try`); }),
    toggle(item) {
      // Goes by what the person saw, so that the same tap in two tabs doesn't undo itself.
      const saved = has(list, item.at);
      const kept = attempt(() => {
        read();
        const next = saved ? without(list, item.at) : withItem(list, { when: now(), ...item });
        const made = writeSaved(next);
        shelf().setItem(KEY, made);
        [text, list] = [made, next];
      });
      tell();
      return kept;
    },
    hear(listener) { listeners.add(listener); return () => void listeners.delete(listener); },
  };
}
