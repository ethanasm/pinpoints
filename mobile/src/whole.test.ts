import { expect, test, vi } from "vitest";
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
  writeWhole(main, spare, list("a"));
  fail.write = true;
  for (const id of ["b", "c"]) {
    expect(() => writeWhole(main, spare, list(id))).toThrow();
    expect(read()).toBe("a");
  }
  fail.write = false;
  writeWhole(main, spare, list("d"));
  expect(read()).toBe("d");
});

test("a swap cut short leaves the new list, and the next write still works", () => {
  const { files, fail, main, spare } = phone();
  writeWhole(main, spare, list("a"));
  fail.swap = true;
  expect(() => writeWhole(main, spare, list("b"))).toThrow();
  expect(files.has("main")).toBe(false);
  expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("b");
  fail.swap = false;
  // Even when that is followed by a write that fails.
  fail.write = true;
  expect(() => writeWhole(main, spare, list("x"))).toThrow();
  expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("b");
  fail.write = false;
  writeWhole(main, spare, list("c"));
  expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("c");
});

test("reads past a file that can't be read", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { main, spare } = phone();
  spare.write(list("a"));
  const broken = { ...main, read: () => { throw new Error("no"); } };
  expect(readWhole(broken, spare, readSaved)?.[0]?.name).toBe("a");
  // And it can still be replaced.
  writeWhole(broken, spare, list("b"));
  expect(readWhole(main, spare, readSaved)?.[0]?.name).toBe("b");
});
