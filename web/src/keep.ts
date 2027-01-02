// What someone saved, kept in this browser and nowhere else. The rules are saved.ts's, the same as the app's.
// Only a site built with PINPOINTS_SAVED=1 uses it (tools/site/next.ts), and the privacy policy has to say so first.
import { has, newest, readSaved, writeSaved, type Item, type Saved } from "./saved.ts";

/**
 * Each thing saved has a key of its own. In one list, two tabs that save at the same moment would both start from the old
 * list, and the later one would undo the other.
 */
const KEY = "saved:";
const TRY = "saved.try";

export interface Keep {
  /** Newest first. The same array until something changes. */
  list(): Saved[];
  /** False when this browser won't keep anything, as some don't in a private window. */
  works(): boolean;
  /** What is kept and couldn't be read: all of it, or the names of those that are damaged, "" where not even that is left. */
  unread(): "all" | string[];
  /** Takes those that are damaged away for good. Only when the person asks. */
  discard(): void;
  /** Reads it all once more. */
  again(): void;
  /** Saves it, or takes it away if it was saved. False when that couldn't be kept, and then nothing has changed. */
  toggle(item: Item & { when?: number }): boolean;
  /** Calls back after every change, one made in another tab too. */
  hear(listener: () => void): () => void;
}

/** What something damaged was called, if that much can be read. */
function nameIn(text: string): string {
  try { const name: unknown = JSON.parse(text)?.[0]?.name; return typeof name === "string" ? name.slice(0, 80) : ""; } catch { return ""; }
}

/** `shelf` is asked for each time, because only reaching for `localStorage` throws where it is blocked. */
export function makeKeep(shelf: () => Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">, tabs: EventTarget, now = Date.now): Keep {
  let seen = "";
  let list: Saved[] = [];
  let unread: "all" | string[] = "all";
  let damaged: string[] = [];
  const listeners = new Set<() => void>();
  /** Another tab may have changed it since, and one in the background isn't always told. */
  const read = () => {
    unread = "all";
    const box = shelf();
    const keys = Array.from({ length: box.length }, (_, i) => box.key(i)).filter((key) => key?.startsWith(KEY)).sort() as string[];
    // One can go while the others are read. One that is damaged doesn't take the rest with it.
    const texts = keys.flatMap((key) => { const text = box.getItem(key); return text === null ? [] : [{ key, text }]; });
    const all = texts.map(({ key, text }) => ({ key, text, own: (readSaved(text) ?? []).filter((s) => KEY + s.at === key) }));
    const kept = all.flatMap((one) => one.own);
    const lost = all.filter((one) => !one.own.length);
    [unread, damaged] = [lost.map((one) => nameIn(one.text)), lost.map((one) => one.key)];
    const fresh = writeSaved(kept);
    if (fresh !== seen) [seen, list] = [fresh, newest(kept)];
  };
  const tell = () => { for (const listener of listeners) listener(); };
  const attempt = (what: () => void) => { try { what(); return true; } catch (error) { console.warn(error); return false; } };
  /** What was read before stays on show when it can't be read now. */
  const look = () => void attempt(read);
  look();
  tabs.addEventListener("storage", (event) => {
    const { key } = event as StorageEvent;
    // Null is for everything cleared at once.
    if (key === null || key.startsWith(KEY)) { look(); tell(); }
  });
  return {
    list: () => list,
    unread: () => unread,
    discard() { attempt(() => { read(); for (const key of damaged) shelf().removeItem(key); read(); }); tell(); },
    again() { look(); tell(); },
    works: () => attempt(() => { shelf().setItem(TRY, "1"); shelf().removeItem(TRY); }),
    toggle(item) {
      // Goes by what the person saw, so that the same tap in two tabs doesn't undo itself.
      const saved = has(list, item.at);
      const kept = attempt(() => {
        read();
        if (saved) shelf().removeItem(KEY + item.at);
        else if (!has(list, item.at)) {
          const text = writeSaved([{ when: now(), ...item }]);
          // Checked before it is written, not by looking for it afterwards: by then another tab may have taken it away.
          if (!readSaved(text)?.length) throw new Error(`Can't keep ${item.at}`);
          shelf().setItem(KEY + item.at, text);
        }
        read();
      });
      tell();
      return kept;
    },
    hear(listener) { listeners.add(listener); return () => void listeners.delete(listener); },
  };
}
