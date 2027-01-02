import { afterEach, expect, test, vi } from "vitest";
import { makeKeep } from "./keep.ts";

const [maui, den, h1] = [{ at: "?in=maui-us-hi", name: "Maui", note: "Hawaii" }, { at: "?fly=SFO~DEN", name: "San Francisco to Denver", note: "Nonstop route" }, { at: "?hotel=hyatt:H1", name: "Test Hyatt", note: "Hyatt", spot: [39.8, -104.7] as [number, number] }];

/** One browser: its tabs share what is kept, and each hears only of what the others change. */
function browser() {
  const kept = new Map<string, string>();
  const tabs: EventTarget[] = [];
  /** What another tab does just before the next write lands. */
  const between: (() => void)[] = [];
  /** And just after it. */
  const after: (() => void)[] = [];
  const says = { full: false, blocked: false, deaf: false };
  let clock = 0;
  const open = () => {
    const tab = new EventTarget();
    tabs.push(tab);
    const change = (key: string, act: () => void) => { act(); if (!says.deaf) for (const t of tabs) if (t !== tab) t.dispatchEvent(Object.assign(new Event("storage"), { key })); };
    return makeKeep(() => {
      if (says.blocked) throw new Error("SecurityError");
      return {
        get length() { return kept.size; },
        key: (i) => [...kept.keys()][i] ?? null,
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, text) => { if (says.full) throw new Error("QuotaExceededError"); between.splice(0).forEach((act) => act()); change(key, () => kept.set(key, text)); after.splice(0).forEach((act) => act()); },
        removeItem: (key) => { between.splice(0).forEach((act) => act()); change(key, () => kept.delete(key)); after.splice(0).forEach((act) => act()); },
      };
    }, tab, () => ++clock);
  };
  return { kept, says, between, after, open, clear: () => { kept.clear(); for (const t of tabs) t.dispatchEvent(Object.assign(new Event("storage"), { key: null })); } };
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

test("what can't be read isn't the same as nothing saved, and it can be tried again", () => {
  quiet();
  const { open, says } = browser();
  expect(open().unread()).toEqual([]);
  open().toggle(maui);
  says.blocked = true;
  const keep = open();
  const heard = vi.fn();
  keep.hear(heard);
  expect([names(keep), keep.unread()]).toEqual([[], "all"]);
  says.blocked = false;
  keep.again();
  expect([names(keep), keep.unread(), heard.mock.calls.length]).toEqual([["Maui"], [], 1]);
});

test("the same list is handed out until something changes, and nothing is left behind by asking", () => {
  const { open, kept, clear } = browser();
  const keep = open();
  keep.toggle(maui);
  const before = keep.list();
  keep.works();
  expect(keep.list()).toBe(before);
  expect([...kept.keys()]).toEqual(["saved:?in=maui-us-hi"]);
  clear();
  expect(keep.list()).toEqual([]);
});

test("whatever another tab does in the middle of a save or a removal, both hold", () => {
  for (const mode of ["save, save", "remove, save", "save, remove", "remove, remove"]) {
    const { open, between } = browser();
    for (const item of [maui, h1]) open().toggle(item);
    const [a, b] = [open(), open()];
    const [mine, theirs] = mode.split(", ");
    const london = { at: "?fly=LON", name: "London", note: "LON" };
    between.push(() => expect(b.toggle(theirs === "save" ? london : maui)).toBe(true));
    expect(a.toggle(mine === "save" ? den : h1)).toBe(true);
    const left = [mine === "save" ? "San Francisco to Denver" : "", theirs === "save" ? "London" : "", mine === "save" ? "Test Hyatt" : "", theirs === "save" ? "Maui" : ""].filter(Boolean).sort();
    expect(names(open()).sort(), mode).toEqual(left);
  }
});

test("the same thing saved and removed in two tabs at once ends as the later one left it", () => {
  for (const first of ["save", "remove"]) {
    const { open, after } = browser();
    if (first === "remove") open().toggle(maui);
    const [a, b] = [open(), open()];
    after.push(() => expect(b.toggle(maui)).toBe(true));
    expect(a.toggle(maui)).toBe(true);
    for (const keep of [a, b, open()]) expect(names(keep), first).toEqual(first === "save" ? [] : ["Maui"]);
  }
});

test("something that can't be kept says so, and leaves nothing behind", () => {
  const { kept, open } = browser();
  const keep = open();
  expect(keep.toggle({ at: "?nothing=1", name: "Nowhere", note: "" })).toBe(false);
  expect([keep.list(), [...kept.keys()]]).toEqual([[], []]);
});

test("damage to one takes only that one, and it can be saved again", () => {
  const { open, kept } = browser();
  open().toggle(den);
  kept.set("saved:?in=maui-us-hi", '[{"at":');
  // Under a name that isn't its own.
  kept.set("saved:?in=tuscany-it", kept.get("saved:?fly=SFO~DEN")!);
  const keep = open();
  expect(names(keep)).toEqual(["San Francisco to Denver"]);
  expect(keep.unread()).toEqual(["", "San Francisco to Denver"]);
  expect(keep.toggle(maui)).toBe(true);
  expect(keep.unread()).toEqual(["San Francisco to Denver"]);
  // Gone only when asked, and nothing else with it.
  keep.discard();
  expect([keep.unread(), [...kept.keys()].sort()]).toEqual([[], ["saved:?fly=SFO~DEN", "saved:?in=maui-us-hi"]]);
  expect(names(open())).toEqual(["Maui", "San Francisco to Denver"]);
});
