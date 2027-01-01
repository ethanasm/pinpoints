import { afterEach, expect, test, vi } from "vitest";
import { makeKeep } from "./keep.ts";

const [maui, den, h1] = [{ at: "?in=maui-us-hi", name: "Maui", note: "Hawaii" }, { at: "?fly=SFO~DEN", name: "San Francisco to Denver", note: "Nonstop route" }, { at: "?hotel=hyatt:H1", name: "Test Hyatt", note: "Hyatt", spot: [39.8, -104.7] as [number, number] }];

/** One browser: its tabs share what is kept, and each hears only of what the others change. */
function browser() {
  const kept = new Map<string, string>();
  const tabs: EventTarget[] = [];
  const says = { full: false, blocked: false, deaf: false };
  let clock = 0;
  const open = () => {
    const tab = new EventTarget();
    tabs.push(tab);
    const change = (key: string, act: () => void) => { act(); if (!says.deaf) for (const t of tabs) if (t !== tab) t.dispatchEvent(Object.assign(new Event("storage"), { key })); };
    return makeKeep(() => {
      if (says.blocked) throw new Error("SecurityError");
      return {
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, text) => { if (says.full) throw new Error("QuotaExceededError"); change(key, () => kept.set(key, text)); },
        removeItem: (key) => change(key, () => kept.delete(key)),
      };
    }, tab, () => ++clock);
  };
  return { kept, says, open, clear: () => { kept.clear(); for (const t of tabs) t.dispatchEvent(Object.assign(new Event("storage"), { key: null })); } };
}
const names = (keep: ReturnType<typeof makeKeep>) => keep.list().map((s) => s.name);

const quiet = () => vi.spyOn(console, "warn").mockImplementation(() => {});
afterEach(() => { vi.restoreAllMocks(); });

test("a route, a place and a hotel are still there the next time, each once, and one goes without the others", () => {
  const { open } = browser();
  const first = open();
  for (const item of [maui, den, h1]) expect(first.toggle(item)).toBe(true);
  const next = open();
  expect(names(next)).toEqual(["Test Hyatt", "San Francisco to Denver", "Maui"]);
  next.toggle(h1);
  expect(names(open())).toEqual(["San Francisco to Denver", "Maui"]);
  // Undone, it is back in its old place.
  next.toggle({ ...maui, when: 1 });
  next.toggle({ ...maui, when: 1 });
  expect(names(open())).toEqual(["San Francisco to Denver", "Maui"]);
});

test("two tabs keep what each saves, and show it at once", () => {
  const { open } = browser();
  const [a, b] = [open(), open()];
  const heard = vi.fn();
  const stop = b.hear(heard);
  a.toggle(maui);
  expect([names(b), heard.mock.calls.length]).toEqual([["Maui"], 1]);
  b.toggle(den);
  expect(names(a)).toEqual(["San Francisco to Denver", "Maui"]);
  stop();
  a.toggle(h1);
  expect(heard).toHaveBeenCalledTimes(2);
});

test("a tab that wasn't told of a change neither loses it nor undoes it", () => {
  const { open, says } = browser();
  const [a, b] = [open(), open()];
  says.deaf = true;
  a.toggle(maui);
  b.toggle(den);
  expect(names(open())).toEqual(["San Francisco to Denver", "Maui"]);
  // Both tabs show it as not saved, and it is saved in both.
  const [c, d] = [open(), open()];
  c.toggle(h1);
  d.toggle(h1);
  expect(names(open())).toEqual(["Test Hyatt", "San Francisco to Denver", "Maui"]);
});

test("a browser that won't keep anything says so, and never pretends", () => {
  quiet();
  const { open, says } = browser();
  const keep = open();
  expect(keep.works()).toBe(true);
  keep.toggle(maui);
  says.full = true;
  expect([keep.works(), keep.toggle(den), names(keep)]).toEqual([false, false, ["Maui"]]);
  says.blocked = true;
  const shut = open();
  expect([shut.works(), shut.toggle(den), names(shut)]).toEqual([false, false, []]);
});

test("the same list is handed out until something changes, and nothing is left behind by asking", () => {
  const { open, kept, clear } = browser();
  const keep = open();
  keep.toggle(maui);
  const before = keep.list();
  keep.works();
  expect(keep.list()).toBe(before);
  expect([...kept.keys()]).toEqual(["saved"]);
  clear();
  expect(keep.list()).toEqual([]);
});

test("damage counts as nothing, and saving works again", () => {
  const { open, kept } = browser();
  kept.set("saved", '[{"at":');
  const keep = open();
  expect(keep.list()).toEqual([]);
  expect(keep.toggle(maui)).toBe(true);
  expect(names(open())).toEqual(["Maui"]);
});
