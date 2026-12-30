// The hotels on the phone: the copy inside the app, or a newer one it has downloaded since.
import { Asset } from "expo-asset";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import { FORMAT, openPack, type AppIndex, type Pack } from "../../shared/pack.ts";
import { shouldFetch, shouldUse } from "./fresh.ts";

const SITE = "https://pinpoints.ethanasm.me";
// The cache, because it can all be downloaded again. If iOS clears it, the copy inside the app is used.
const folder = new Directory(Paths.cache, "hotels");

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

/** Drops what was downloaded, leaving the copy inside the app. */
export const forget = () => { if (folder.exists) folder.delete(); };

/** The newest copy on the phone. Anything older or broken is deleted. */
export async function newest(): Promise<Pack> {
  const [asset] = await Asset.loadAsync(require("../assets/data/hotels.pack") as number);
  let best = open(new File(asset!.localUri!));
  let kept: File | undefined;
  for (const file of folder.exists ? folder.list() : []) {
    if (!(file instanceof File)) continue;
    let pack: Pack | undefined;
    try {
      pack = open(file);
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

/** Downloads newer hotels if the site has any. */
export async function fetchNewer(now: Pack): Promise<Pack | "none" | "failed"> {
  try {
    const response = await fetch(`${SITE}/data/app.json`, { cache: "no-store" });
    if (!response.ok) return "failed";
    const { format, hotels } = (await response.json()) as AppIndex;
    if (format !== FORMAT || !shouldFetch(hotels, now)) return "none";
    folder.create({ idempotent: true, intermediates: true });
    // Under another name until it is known to be whole.
    const part = new File(Paths.cache, "hotels.part");
    if (part.exists) part.delete();
    await File.downloadFileAsync(`${SITE}${hotels.path}`, part);
    const pack = open(part);
    if (pack.version !== hotels.version || part.md5 !== hotels.md5) throw new Error("The download isn't what the site said");
    const file = new File(folder, `${pack.version}.pack`);
    if (file.exists) file.delete();
    await part.move(file);
    return open(file);
  } catch (error) {
    console.warn(error);
    return "failed";
  }
}
