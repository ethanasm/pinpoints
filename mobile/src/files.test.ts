// The downloaded data on a phone, through what can go wrong: the app is ended half way, a file is damaged, an update comes.
// files.ts itself, on a real folder in the place of the phone's.
import { createHash } from "node:crypto";
import { closeSync, existsSync, fstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { FORMAT, writePack, type AppIndex, type Kind, type Pack } from "../../shared/pack.ts";
import { readSaved, writeSaved } from "../../web/src/saved.ts";
import { readWhole, writeWhole, type Slot } from "./whole.ts";

/** The parts of files.ts used here. Its own types need the app's packages, which the site's tests don't install. */
interface Files {
  newest(kind: Kind): Promise<Pack>;
  forget(kind: Kind): void;
  askSite(): Promise<AppIndex | null>;
  fetchNewer(kind: Kind, index: AppIndex, now: Pack): Promise<Pack | null>;
}

const phone = vi.hoisted(() => ({ root: "", inside: "", download: (_url: string): Uint8Array => { throw new Error("no connection"); } }));

vi.mock("expo-asset", () => ({ Asset: { loadAsync: async () => [{ localUri: phone.inside }] } }));
vi.mock("expo-file-system", () => {
  const path = (parts: (string | { uri: string })[]) => join(...parts.map((p) => (typeof p === "string" ? p : p.uri)));
  /** As on a phone, where neither a download nor a move takes the place of a file by itself. */
  const taken = (to: { uri: string }) => { if (existsSync(to.uri)) throw new Error(`${to.uri} is already there`); };
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = path(parts); }
    get name() { return this.uri.split("/").at(-1)!; }
    get exists() { return existsSync(this.uri); }
    get md5() { return createHash("md5").update(readFileSync(this.uri)).digest("hex"); }
    open() {
      const handle = openSync(this.uri, "r");
      return { offset: 0, size: fstatSync(handle).size, readBytesSync(length: number) { const bytes = new Uint8Array(length); return bytes.subarray(0, readSync(handle, bytes, 0, length, this.offset)); }, close: () => closeSync(handle) };
    }
    delete() { rmSync(this.uri); }
    async move(to: File) { taken(to); renameSync(this.uri, to.uri); this.uri = to.uri; }
    static async downloadFileAsync(url: string, to: File) { taken(to); writeFileSync(to.uri, phone.download(url)); return to; }
  }
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = path(parts); }
    get exists() { return existsSync(this.uri); }
    create(o: { idempotent?: boolean } = {}) { if (!o.idempotent) taken(this); mkdirSync(this.uri, { recursive: true }); }
    delete() { rmSync(this.uri, { recursive: true }); }
    list() { return readdirSync(this.uri).map((name) => (statSync(join(this.uri, name)).isDirectory() ? new Directory(this, name) : new File(this, name))); }
  }
  return { File, Directory, FileMode: { ReadOnly: "r" }, Paths: { get cache() { return { uri: join(phone.root, "cache") }; } } };
});

// The copies inside the app, which files.ts asks for by name and which aren't made yet when these run.
const inside = registerHooks({
  resolve: (name, context, next) => (name.endsWith(".pack") ? { url: `pack:${name}`, format: "commonjs", shortCircuit: true } : next(name, context)),
  load: (url, context, next) => (url.startsWith("pack:") ? { format: "commonjs", source: "module.exports = 1", shortCircuit: true } : next(url, context)),
});
afterAll(() => inside.deregister());

const md5 = (body: Uint8Array) => createHash("md5").update(body).digest("hex");
const pack = (version: string, built: string, hotels = version) => writePack(version, built, new Map([["places.json", JSON.stringify({ built })], ["us.json", JSON.stringify({ hotels })]]));
const OLD = pack("old", "2026-12-24");
const WEEK = pack("week", "2026-12-31");
const NEXT = pack("next", "2027-01-07");
const indexOf = (version: string, built: string, body: Uint8Array): AppIndex => ({ format: FORMAT, hotels: { version, built, path: `/data/${version}/app.txt`, md5: md5(body) } });
const next = indexOf("next", "2027-01-07", NEXT);

/** What a download is kept as. */
const as = (version: string, body: Uint8Array) => `${version}.${md5(body)}.pack`;
const cache = (...names: string[]) => join(phone.root, "cache", ...names);
const kept = () => (existsSync(cache("hotels")) ? readdirSync(cache("hotels")) : []);
const hotels = (from: Pack) => (JSON.parse(from.read("us.json")!) as { hotels: string }).hotels;

/** Opening the app again: nothing is remembered but what is in its files. */
async function launch(): Promise<Files> {
  vi.resetModules();
  return (await import(/* @vite-ignore */ "./files.ts" as string)) as Files;
}
const update = (app: Uint8Array) => writeFileSync(phone.inside, app);

beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  phone.root = mkdtempSync(join(tmpdir(), "pinpoints-"));
  phone.inside = join(phone.root, "inside.pack");
  mkdirSync(cache());
  update(OLD);
  // An install that has already fetched one newer week.
  const app = await launch();
  phone.download = () => WEEK;
  await app.fetchNewer("hotels", indexOf("week", "2026-12-31", WEEK), await app.newest("hotels"));
  phone.download = () => { throw new Error("no connection"); };
  expect(kept()).toEqual([as("week", WEEK)]);
});
afterEach(() => { vi.restoreAllMocks(); rmSync(phone.root, { recursive: true }); });

test("with no connection, the last download still opens", async () => {
  const app = await launch();
  await expect(app.fetchNewer("hotels", next, await app.newest("hotels"))).rejects.toThrow("no connection");
  expect(hotels(await (await launch()).newest("hotels"))).toBe("week");
});

test("ended half way through a download, it opens with the last whole one and fetches the new one again", async () => {
  writeFileSync(cache("hotels.part"), NEXT.subarray(0, NEXT.length / 2));
  const app = await launch();
  const now = await app.newest("hotels");
  expect(hotels(now)).toBe("week");
  phone.download = () => NEXT;
  expect(hotels((await app.fetchNewer("hotels", next, now))!)).toBe("next");
  expect(hotels(await (await launch()).newest("hotels"))).toBe("next");
  expect(kept()).toEqual([as("next", NEXT)]);
  expect(existsSync(cache("hotels.part"))).toBe(false);
});

test("a download that is cut short or changed on the way never takes the place of a whole one", async () => {
  const changed = new Uint8Array(NEXT);
  changed[changed.length - 4]! ^= 1;
  for (const bad of [NEXT.subarray(0, -5), changed, new TextEncoder().encode("<!doctype html>")]) {
    phone.download = () => bad;
    const app = await launch();
    await expect(app.fetchNewer("hotels", next, await app.newest("hotels"))).rejects.toThrow();
    expect(hotels(await (await launch()).newest("hotels"))).toBe("week");
  }
});

test("a kept file that was cut short is dropped for the copy inside the app", async () => {
  writeFileSync(cache("hotels", as("week", WEEK)), WEEK.subarray(0, -5));
  expect(hotels(await (await launch()).newest("hotels"))).toBe("old");
  expect(kept()).toEqual([]);
});

test("an update of the app keeps a newer download, and drops an older one or one it can't read", async () => {
  update(pack("app", "2026-12-28"));
  expect(hotels(await (await launch()).newest("hotels"))).toBe("week");
  // One of another format, which would win by its date if it were read.
  const other = new TextDecoder().decode(pack("before", "2027-01-20")).replace(`"format":${FORMAT}`, `"format":${FORMAT - 1}`);
  writeFileSync(cache("hotels", "before.pack"), other);
  expect(hotels(await (await launch()).newest("hotels"))).toBe("week");
  expect(kept()).toEqual([as("week", WEEK)]);
  update(NEXT);
  expect(hotels(await (await launch()).newest("hotels"))).toBe("next");
  expect(kept()).toEqual([]);
});

// By the rules in whole.ts and saved.ts, on files like those in keep.ts. scripts/ios-upgrade.sh tries keep.ts itself.
test("what someone saved, old addresses too, outlives all of it", async () => {
  const slot = (name: string): Slot & { path: string } => ({
    path: join(phone.root, name),
    read() { return existsSync(this.path) ? readFileSync(this.path, "utf8") : null; },
    write(text) { writeFileSync(this.path, text); },
    replace(other) { renameSync(this.path, (other as typeof this).path); },
  });
  const [main, spare] = [slot("saved.json"), slot("saved.new.json")];
  // One kept under an address that the newest hotels don't have any more.
  const list = [{ at: "?hotel=hyatt:GONE", name: "A hotel", note: "Hyatt", spot: [39.8, -104.7] as [number, number], when: 2 }, { at: "?in=maui-us-hi", name: "Maui", note: "Hawaii", when: 1 }];
  writeWhole(main, spare, writeSaved(list), readSaved);
  writeFileSync(spare.path, writeSaved(list).slice(0, 20));
  writeFileSync(cache("hotels.part"), NEXT.subarray(0, 9));
  update(NEXT);
  const app = await launch();
  await app.newest("hotels");
  app.forget("hotels");
  expect(readWhole(slot("saved.json"), slot("saved.new.json"), readSaved)).toEqual(list);
});

test("a kept file that was damaged at the same length is dropped too, wherever it is", async () => {
  const end = new Uint8Array(WEEK).fill(32, WEEK.length - 12);
  // Still whole as JSON, so only the checksum tells.
  const letter = new TextEncoder().encode(new TextDecoder().decode(WEEK).replace('"hotels":"week"', '"hotels":"weak"'));
  for (const damaged of [end, letter]) {
    expect(damaged.length).toBe(WEEK.length);
    mkdirSync(cache("hotels"), { recursive: true });
    writeFileSync(cache("hotels", as("week", WEEK)), damaged);
    expect(hotels(await (await launch()).newest("hotels"))).toBe("old");
    expect(kept()).toEqual([]);
  }
  // And the site's copy is fetched again.
  const app = await launch();
  phone.download = () => WEEK;
  await app.fetchNewer("hotels", indexOf("week", "2026-12-31", WEEK), await app.newest("hotels"));
  expect(hotels(await (await launch()).newest("hotels"))).toBe("week");
});

test("a file kept by an older app, whose name has no checksum, is used while all of it can be read", async () => {
  rmSync(cache("hotels", as("week", WEEK)));
  writeFileSync(cache("hotels", "week.pack"), WEEK);
  const app = await launch();
  const now = await app.newest("hotels");
  expect(hotels(now)).toBe("week");
  phone.download = () => NEXT;
  await app.fetchNewer("hotels", next, now);
  expect(hotels(await (await launch()).newest("hotels"))).toBe("next");
  expect(kept()).toEqual([as("next", NEXT)]);

  rmSync(cache("hotels", as("next", NEXT)));
  writeFileSync(cache("hotels", "week.pack"), new Uint8Array(WEEK).fill(32, WEEK.length - 12));
  expect(hotels(await (await launch()).newest("hotels"))).toBe("old");
  expect(kept()).toEqual([]);
});
