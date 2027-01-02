// What someone saved, through disks that fail. keep.ts itself, with files in a folder.
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readSaved, writeSaved } from "../../web/src/saved.ts";

const disk = vi.hoisted(() => ({ folder: "", full: false, room: 5, unreadable: 0, said: [] as string[] }));
vi.mock("expo-file-system", () => ({
  Paths: { document: "." },
  File: class {
    path: string;
    constructor(_: string, name: string) { this.path = join(disk.folder, name); }
    get exists() { return existsSync(this.path); }
    bytesSync() { if (disk.unreadable-- > 0) throw new Error("can't be read"); return new Uint8Array(readFileSync(this.path)); }
    write(text: string) { writeFileSync(this.path, disk.full ? Buffer.from(text).subarray(0, disk.room) : text); if (disk.full) throw new Error("no space"); }
    moveSync(to: { path: string }) { renameSync(this.path, to.path); }
  },
}));
vi.mock("expo-router", () => ({ useFocusEffect() {} }));
vi.mock("react-native", () => ({ Alert: { alert: (title: string) => { disk.said.push(title); } } }));
vi.mock("react", () => ({ useSyncExternalStore: (_: unknown, get: () => unknown) => get(), useState() {}, useCallback() {}, useMemo() {}, useEffect() {} }));

const [denver, tuscany, newYork] = [{ at: "?fly=SFO~DEN", name: "Denver", note: "Nonstop route", when: 1 }, { at: "?in=tuscany-it", name: "Tuscany", note: "Italy", when: 2 }, { at: "?fly=LAX~JFK", name: "New York", note: "Nonstop route" }];
const main = () => join(disk.folder, "saved.json");
const names = (list: { name: string }[]) => list.map((s) => s.name).sort();
const onDisk = () => names(readSaved(readFileSync(main(), "utf8"))!);
/** What's tested of keep.ts. The checks of types run without the app's packages, so its own types can't be read here. */
interface App { useSaved(): { name: string }[]; useUnread(): boolean; lookAgain(): void; toggle(item: { at: string; name: string; note: string }): void }
const KEEP = "./keep.ts";
const open = async (): Promise<App> => { vi.resetModules(); return import(KEEP); };
const OLD = ["Denver", "Tuscany"];

beforeEach(() => {
  Object.assign(disk, { folder: mkdtempSync(join(tmpdir(), "saved-")), full: false, room: 5, unreadable: 0, said: [] });
  writeFileSync(main(), writeSaved([tuscany, denver]));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { rmSync(disk.folder, { recursive: true, force: true }); vi.restoreAllMocks(); });

test("a list that couldn't be read when the app opened is read before anything is added to it", async () => {
  disk.unreadable = 1;
  const app = await open();
  expect([app.useSaved(), app.useUnread()]).toEqual([[], true]);
  app.toggle(newYork);
  expect([names(app.useSaved()), app.useUnread(), disk.said]).toEqual([["Denver", "New York", "Tuscany"], false, []]);
  expect(names((await open()).useSaved())).toEqual(["Denver", "New York", "Tuscany"]);
});

test("one that looked unsaved only because nothing was read isn't taken away", async () => {
  disk.unreadable = 1;
  (await open()).toggle(denver);
  expect(onDisk()).toEqual(OLD);
});

test("while it can't be read, a save says so and changes nothing", async () => {
  disk.unreadable = 99;
  const app = await open();
  for (let i = 0; i < 2; i++) app.toggle(newYork);
  expect(disk.said).toEqual(["That couldn't be saved", "That couldn't be saved"]);
  disk.unreadable = 0;
  expect(onDisk()).toEqual(OLD);
  app.toggle(newYork);
  expect(onDisk()).toEqual(["Denver", "New York", "Tuscany"]);
});

test("trying again reads what was saved, or says that it still can't", async () => {
  disk.unreadable = 2;
  const app = await open();
  app.lookAgain();
  expect([app.useSaved(), app.useUnread(), disk.said]).toEqual([[], true, ["We still couldn't read it"]]);
  app.lookAgain();
  expect([names(app.useSaved()), app.useUnread(), disk.said.length]).toEqual([OLD, false, 1]);
  expect(onDisk()).toEqual(OLD);
});

test("a full phone, then a file that can't be read, leave what was there", async () => {
  const app = await open();
  disk.full = true;
  app.toggle(newYork);
  disk.unreadable = 1;
  app.toggle(newYork);
  expect([onDisk(), disk.said.length, names((await open()).useSaved())]).toEqual([OLD, 2, OLD]);
  disk.full = false;
  app.toggle(denver);
  expect(names((await open()).useSaved())).toEqual(["Tuscany"]);
});

test("nothing read at first, then a full phone, then space again", async () => {
  disk.unreadable = 1;
  const app = await open();
  disk.full = true;
  app.toggle(newYork);
  expect([onDisk(), disk.said.length]).toEqual([OLD, 1]);
  disk.full = false;
  app.toggle(newYork);
  expect(names((await open()).useSaved())).toEqual(["Denver", "New York", "Tuscany"]);
});

test("a new phone has nothing saved, and says nothing is wrong", async () => {
  rmSync(main());
  const app = await open();
  expect([app.useSaved(), app.useUnread()]).toEqual([[], false]);
  app.toggle(newYork);
  expect([onDisk(), disk.said]).toEqual([["New York"], []]);
});

test("a first save cut off inside a letter doesn't stand in the way of later ones", async () => {
  rmSync(main());
  const zurich = { at: "?in=zurich-ch", name: "Z\u00fcrich", note: "Switzerland" };
  const app = await open();
  const text = writeSaved([{ ...zurich, when: Date.now() }]);
  Object.assign(disk, { full: true, room: Buffer.from(text).indexOf(0xc3) + 1 });
  app.toggle(zurich);
  expect([disk.said.length, existsSync(main())]).toEqual([1, false]);
  disk.full = false;
  const again = await open();
  expect([again.useSaved(), again.useUnread()]).toEqual([[], false]);
  again.toggle(zurich);
  expect(onDisk()).toEqual(["Z\u00fcrich"]);
});
