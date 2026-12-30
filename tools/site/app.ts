// The hotels as the iPhone app gets them: a copy inside the app, and a newer one from the site.
// `npm run data` in mobile/ runs this to write the copy that ships inside.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PlacesFile } from "../../shared/packed.ts";
import { FORMAT, writePack, type AppIndex } from "../../shared/pack.ts";
import { packCommitted } from "./pack.ts";

type Packed = ReturnType<typeof packCommitted>;

/** Text, so that GitHub Pages compresses it: 10 MB goes over the network as about 2. */
const NAME = "app.txt";

/** What the site serves for the app, by path. */
export function appFiles({ version, files }: Packed): Map<string, string | Uint8Array<ArrayBuffer>> {
  const { built } = JSON.parse(files.get("places.json")!) as PlacesFile;
  const pack = writePack(version, built, files);
  const path = `data/${version}/${NAME}`;
  const index: AppIndex = { format: FORMAT, hotels: { version, built, path: `/${path}`, md5: createHash("md5").update(pack).digest("hex") } };
  return new Map<string, string | Uint8Array<ArrayBuffer>>([["data/app.json", JSON.stringify(index)], [path, pack]]);
}

if (import.meta.main) {
  const folder = join(import.meta.dirname, "../../mobile/assets/data");
  const served = appFiles(packCommitted(process.env.PINPOINTS_DATA));
  mkdirSync(folder, { recursive: true });
  for (const [path, body] of served) if (path.endsWith(NAME)) writeFileSync(join(folder, "hotels.pack"), body);
  console.log("Wrote mobile/assets/data/hotels.pack");
}
