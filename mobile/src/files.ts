// The data on the phone: the copies inside the app, or newer ones it has downloaded since.
import { Asset } from "expo-asset";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import { FORMAT, openPack, type AppIndex, type Kind, type Pack } from "../../shared/pack.ts";
import { shouldFetch, shouldUse } from "./fresh.ts";

const SITE = "https://pinpoints.ethanasm.me";
const INSIDE: Record<Kind, number> = {
  hotels: require("../assets/data/hotels.pack") as number,
  flights: require("../assets/data/flights.pack") as number,
  trains: require("../assets/data/trains.pack") as number,
};
// The cache, because it can all be downloaded again. If iOS clears it, the copy inside the app is used.
const folderOf = (kind: Kind) => new Directory(Paths.cache, kind);

function open(file: File): Pack {
  const handle = file.open(FileMode.ReadOnly);
  const pack = openPack((from, length) => {
    handle.offset = from;
    const bytes = handle.readBytesSync(length);
    if (bytes.length !== length) throw new Error(`${file.name} is cut short`);
    return bytes;
  });
  if (handle.size !== pack.size) throw new Error(`${file.name} is ${handle.size} bytes, not ${pack.size}`);
  return pack;
}

/** What a download is kept as: its name holds the site's checksum, so that damage shows however long ago it was checked. */
const nameOf = (version: string, md5: string) => `${version}.${md5}.pack`;

/** Opens a download that was kept, if it is still what came from the site. */
function reopen(file: File): Pack {
  const [, md5] = /\.([0-9a-f]{32})\.pack$/.exec(file.name) ?? [];
  if (md5 && file.md5 !== md5) throw new Error(`${file.name} is damaged`);
  const pack = open(file);
  // Up to 0.3.3 the name had no checksum. All of such a file is read instead, until the next download takes its place.
  if (!md5) for (const name of pack.names) JSON.parse(pack.read(name)!);
  return pack;
}

/** Drops what was downloaded, leaving the copy inside the app. */
export function forget(kind: Kind): void {
  const folder = folderOf(kind);
  if (folder.exists) folder.delete();
}

/** The newest copy on the phone. Anything older or broken is deleted. */
export async function newest(kind: Kind): Promise<Pack> {
  const [asset] = await Asset.loadAsync(INSIDE[kind]);
  let best = open(new File(asset!.localUri!));
  let kept: File | undefined;
  const folder = folderOf(kind);
  for (const file of folder.exists ? folder.list() : []) {
    if (!(file instanceof File)) continue;
    let pack: Pack | undefined;
    try {
      pack = reopen(file);
    } catch (error) {
      console.warn(error);
    }
    if (pack && shouldUse(pack, best)) {
      kept?.delete();
      [best, kept] = [pack, file];
    } else file.delete();
  }
  return best;
}

/** What the site has, or null for a format that this app can't read. */
export async function askSite(): Promise<AppIndex | null> {
  const response = await fetch(`${SITE}/data/app.json`, { cache: "no-store" });
  if (!response.ok) throw new Error(String(response.status));
  const index = (await response.json()) as AppIndex;
  return index.format === FORMAT ? index : null;
}

/** Downloads a newer copy if the site has one. */
export async function fetchNewer(kind: Kind, index: AppIndex, now: Pack): Promise<Pack | null> {
  const site = index[kind];
  if (!site || !shouldFetch(site, now)) return null;
  const folder = folderOf(kind);
  folder.create({ idempotent: true, intermediates: true });
  // Under another name until it is known to be whole.
  const part = new File(Paths.cache, `${kind}.part`);
  if (part.exists) part.delete();
  await File.downloadFileAsync(`${SITE}${site.path}`, part);
  const pack = open(part);
  if (pack.version !== site.version || part.md5 !== site.md5) throw new Error("The download isn't what the site said");
  const file = new File(folder, nameOf(pack.version, site.md5));
  if (file.exists) file.delete();
  await part.move(file);
  return open(file);
}
