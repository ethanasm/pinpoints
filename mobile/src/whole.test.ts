import { expect, test } from "vitest";
import { readSaved } from "../../web/src/saved.ts";
import { readWhole, writeWhole, type Slot } from "./whole.ts";

/** Two files, and what goes wrong with them. */
function phone() {
  const files = new Map<string, string>();
  const fail = { write: false, swap: false };
  const slot = (name: string): Slot & { name: string } => ({
    name,
    read: () => files.get(name) ?? null,
    write: (text) => { files.set(name, fail.write ? text.slice(0, 5) : text); if (fail.write) throw new Error("full"); },
    replace: (other) => { const to = (other as unknown as { name: string }).name; files.delete(to); if (fail.swap) throw new Error("cut short"); files.set(to, files.get(name)!); files.delete(name); },
  });
  return { files, fail, main: slot("main"), spare: slot("spare") };
}
const list = (id: string) => JSON.stringify([{ at: `?in=${id}`, name: id, note: "", when: 1 }]);

test("a write that fails, even again and again, leaves the last whole list", () => {
  const { fail, main, spare } = phone();
  const read = () => readWhole(main, spare, readSaved)?.[0]?.name;
  expect(read()).toBeUndefined();
  writeWhole(main, spare, list("a"), readSaved);
  fail.write = true;
  for (const id of ["b", "c"]) {
    expect(() => writeWhole(main, spare, list(id), readSaved)).toThrow();
    expect(read()).toBe("a");
  }
  fail.write = false;
  writeWhole(main, spare, list("d"), readSaved);
  expect(read()).toBe("d");
});

test("a swap cut short leaves the new list, and the next write still works", () => {
  const { files, fail, main, spare } = phone();
  writeWhole(main, spare, list("a"), readSaved);
  fail.swap = true;
  expect(() => writeWhole(main, spare, list("b"), readSaved)).toThrow();
  expect(files.has("main")).toBe(false);
  expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("b");
  fail.swap = false;
  // Even when that is followed by a write that fails.
  fail.write = true;
  expect(() => writeWhole(main, spare, list("x"), readSaved)).toThrow();
  expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("b");
  fail.write = false;
  writeWhole(main, spare, list("c"), readSaved);
  expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("c");
});

test("a file that can't be read is no sign that it is empty: nothing is read past it or written over it", () => {
  for (const which of ["main", "spare"] as const) {
    const { files, main, spare } = phone();
    if (which === "main") writeWhole(main, spare, list("a"), readSaved);
    else files.set("spare", list("a"));
    const before = [...files];
    const broken = { ...(which === "main" ? main : spare), read: () => { throw new Error("no"); } };
    const [first, second] = which === "main" ? [broken, spare] : [main, broken];
    expect(() => readWhole(first, second, readSaved)).toThrow("no");
    expect(() => writeWhole(first, second, list("b"), readSaved)).toThrow("no");
    expect([...files]).toEqual(before);
    expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("a");
  }
});

test("a spare that was cut short never takes the place of a whole file, or of none", () => {
  const { files, main, spare } = phone();
  files.set("spare", list("a").slice(0, 5));
  expect(readWhole(main, spare, readSaved)).toBeNull();
  writeWhole(main, spare, list("b"), readSaved);
  files.set("spare", list("c").slice(0, 5));
  writeWhole(main, spare, list("d"), readSaved);
  expect([...files.keys()]).toEqual(["main"]);
  // A main file that is damaged gives way to a whole spare.
  files.set("main", "[{");
  files.set("spare", list("e"));
  const full = { ...spare, write: () => { throw new Error("full"); } };
  expect(() => writeWhole(main, full, list("f"), readSaved)).toThrow("full");
  expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("e");
});
